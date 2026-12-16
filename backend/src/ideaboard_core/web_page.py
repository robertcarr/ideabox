"""Reads a public web page for a link card's preview: its title, preview image and readable text.

The address comes from a person, so fetching it must not reach anything private:
- only http and https, only the standard ports (80, 443);
- every address the name resolves to must be public (no loopback, private, link-local or reserved
  ranges: that covers the Lambda runtime API on 127.0.0.1 and cloud metadata endpoints);
- the connection goes to the address that was checked, not a fresh lookup, so the name cannot be
  pointed somewhere else in between (DNS rebinding); TLS still verifies the certificate for the name;
- each redirect is checked the same way, at most MAX_REDIRECTS of them;
- at most MAX_BYTES are read, within TIMEOUT seconds per step.
"""

from __future__ import annotations

import http.client
import ipaddress
import re
import socket
import ssl
import time
from dataclasses import dataclass
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

MAX_BYTES = 1_500_000
MAX_REDIRECTS = 4
TIMEOUT = 5.0
DEADLINE = 10.0  # for the whole read, redirects included
MAX_TEXT = 6_000
USER_AGENT = "Mozilla/5.0 (compatible; FloatyardLinkPreview/1.0)"


class PageError(Exception):
    """The page could not be read; the message can be shown to the person."""


@dataclass
class Page:
    url: str  # after redirects
    title: str = ""
    description: str = ""
    image: str = ""
    site_name: str = ""
    text: str = ""


def _public_addresses(host: str, port: int) -> list[str]:
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as err:
        raise PageError("That website could not be found.") from err
    addresses = list(dict.fromkeys(info[4][0] for info in infos))
    for a in addresses:
        ip = ipaddress.ip_address(a.split("%")[0])
        if not ip.is_global or ip.is_multicast:
            raise PageError("That address is not a public website.")
    if not addresses:
        raise PageError("That website could not be found.")
    return addresses


class _PinnedHTTPS(http.client.HTTPSConnection):
    """HTTPS to a checked IP address, with the certificate verified for the host name."""

    def __init__(self, ip: str, host: str, port: int, timeout: float):
        super().__init__(host, port, timeout=timeout, context=ssl.create_default_context())
        self._ip = ip

    def connect(self) -> None:
        sock = socket.create_connection((self._ip, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)  # type: ignore[attr-defined]


class _PinnedHTTP(http.client.HTTPConnection):
    def __init__(self, ip: str, host: str, port: int, timeout: float):
        super().__init__(host, port, timeout=timeout)
        self._ip = ip

    def connect(self) -> None:
        self.sock = socket.create_connection((self._ip, self.port), self.timeout)


def check_url(url: str) -> tuple[str, str, int, str]:
    """(scheme, host, port, path) for an address this module may fetch, or PageError."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise PageError("Only http and https website addresses can be previewed.")
    if parts.username or parts.password:
        raise PageError("Addresses with a user name or password cannot be previewed.")
    default = 443 if parts.scheme == "https" else 80
    try:
        port = parts.port or default
    except ValueError as err:
        raise PageError("That address is not valid.") from err
    if port != default:
        raise PageError("Only websites on the usual ports can be previewed.")
    path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
    return parts.scheme, parts.hostname, port, path


def fetch(url: str) -> tuple[str, str, bytes]:
    """(final url, content type, body) of a public page, following checked redirects."""
    give_up = time.monotonic() + DEADLINE
    for _ in range(MAX_REDIRECTS + 1):
        left = give_up - time.monotonic()
        if left <= 0:
            raise PageError("The website took too long to answer.")
        scheme, host, port, path = check_url(url)
        ip = _public_addresses(host, port)[0]
        conn_class = _PinnedHTTPS if scheme == "https" else _PinnedHTTP
        conn = conn_class(ip, host, port, min(TIMEOUT, left))
        try:
            conn.request(
                "GET",
                path,
                headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5"},
            )
            resp = conn.getresponse()
            if resp.status in (301, 302, 303, 307, 308):
                location = resp.getheader("Location")
                if not location:
                    raise PageError("The website sent a redirect without an address.")
                url = urljoin(url, location)
                continue
            if resp.status >= 400:
                raise PageError(f"The website answered with an error ({resp.status}).")
            body = resp.read(MAX_BYTES)
            return url, resp.getheader("Content-Type") or "", body
        except (OSError, http.client.HTTPException) as err:
            raise PageError("The website could not be reached.") from err
        finally:
            conn.close()
    raise PageError("The website redirected too many times.")


class _Reader(HTMLParser):
    """Collects the title, preview metadata and visible text of an HTML page."""

    SKIP = {"script", "style", "noscript", "template", "svg", "nav", "footer", "form"}
    BLOCKS = {"p", "h1", "h2", "h3", "li", "td", "blockquote", "article", "section", "div", "br"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.meta: dict[str, str] = {}
        self.title = ""
        self._in_title = False
        self._skip = 0
        self._text: list[str] = []
        self._size = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "meta":
            key = (a.get("property") or a.get("name") or "").lower()
            if key and "content" in a and key not in self.meta:
                self.meta[key] = a["content"].strip()
        elif tag == "title":
            self._in_title = True
        if tag in self.SKIP:
            self._skip += 1
        if tag in self.BLOCKS:
            self._text.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        if tag in self.SKIP and self._skip:
            self._skip -= 1

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data
            return
        if self._skip or self._size > MAX_TEXT * 2:
            return
        self._text.append(data)
        self._size += len(data)

    def text(self) -> str:
        lines = (re.sub(r"\s+", " ", line).strip() for line in "".join(self._text).split("\n"))
        return "\n".join(line for line in lines if len(line) > 1)[:MAX_TEXT]


def _clean(s: str, limit: int) -> str:
    return re.sub(r"\s+", " ", s).strip()[:limit]


def _decode(body: bytes, content_type: str) -> str:
    m = re.search(r"charset=([\w-]+)", content_type, re.I) or re.search(
        rb'<meta[^>]+charset=["\']?([\w-]+)', body[:4096], re.I
    )
    charset = m.group(1) if m else "utf-8"
    if isinstance(charset, bytes):
        charset = charset.decode("ascii", "ignore")
    try:
        return body.decode(charset, errors="replace")
    except LookupError:
        return body.decode("utf-8", errors="replace")


def parse(url: str, content_type: str, body: bytes) -> Page:
    if "html" not in content_type.lower() and not body.lstrip()[:15].lower().startswith((b"<!doctype", b"<html")):
        raise PageError("That address is not a web page (it may be a file).")
    reader = _Reader()
    reader.feed(_decode(body, content_type))
    m = reader.meta
    image = m.get("og:image") or m.get("og:image:url") or m.get("twitter:image") or m.get("twitter:image:src") or ""
    image = urljoin(url, image) if image else ""
    # Only https pictures: the app is served over https, and its content policy allows https images.
    if not image.startswith("https://") or len(image) > 2_000:
        image = ""
    return Page(
        url=url,
        title=_clean(m.get("og:title") or reader.title or m.get("twitter:title") or "", 200),
        description=_clean(m.get("og:description") or m.get("description") or m.get("twitter:description") or "", 500),
        image=image,
        site_name=_clean(m.get("og:site_name") or "", 100),
        text=reader.text(),
    )


def read_page(url: str) -> Page:
    final, content_type, body = fetch(url)
    return parse(final, content_type, body)
