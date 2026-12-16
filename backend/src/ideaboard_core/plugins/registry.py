"""Registered plugins, their kinds and their tools."""

import re
from typing import Any

from .base import ItemModel, KindSpec, Plugin, ToolSpec

_TOOL_NAME = re.compile(r"^[a-z][a-z0-9_]{0,63}$")


class PluginError(Exception):
    pass


class Registry:
    def __init__(self) -> None:
        self._plugins: dict[str, Plugin] = {}
        self._kinds: dict[str, KindSpec] = {}
        self._tools: dict[str, ToolSpec] = {}

    def register(self, plugin: Plugin) -> None:
        if plugin.id in self._plugins:
            raise PluginError(f"Plugin {plugin.id!r} is already registered.")
        for k in plugin.kinds:
            if k.kind in self._kinds:
                raise PluginError(f"Kind {k.kind!r} from {plugin.id!r} is already defined.")
        for t in plugin.tools:
            if not _TOOL_NAME.match(t.name):
                raise PluginError(f"Tool name {t.name!r} must be lower_snake_case.")
            if t.name in self._tools:
                raise PluginError(f"Tool {t.name!r} from {plugin.id!r} is already defined.")
        self._plugins[plugin.id] = plugin
        self._kinds.update({k.kind: k for k in plugin.kinds})
        self._tools.update({t.name: t for t in plugin.tools})

    @property
    def plugins(self) -> list[Plugin]:
        return list(self._plugins.values())

    @property
    def tools(self) -> list[ToolSpec]:
        return list(self._tools.values())

    @property
    def kinds(self) -> list[str]:
        return sorted(self._kinds)

    def kind(self, name: str) -> KindSpec | None:
        return self._kinds.get(name)

    def tool(self, name: str) -> ToolSpec | None:
        return self._tools.get(name)

    def validate_item(self, data: dict[str, Any]) -> ItemModel:
        """Validates an item's content against its kind's model. Unknown kinds are refused."""
        from .core import BASE_FIELDS

        data = {k: v for k, v in data.items() if k not in BASE_FIELDS}
        spec = self._kinds.get(str(data.get("kind")))
        if spec is None:
            raise PluginError(f"No plugin defines the kind {data.get('kind')!r}.")
        return spec.model.model_validate(data)


def default_registry() -> Registry:
    """The plugins this deployment ships with. To add one, list it here."""
    from .core import core_plugin
    from .plan import plan_plugin
    from .proscons import proscons_plugin
    from .research import research_plugin
    from .sketch import sketch_plugin

    registry = Registry()
    for plugin in (core_plugin(), proscons_plugin(), sketch_plugin(), plan_plugin(), research_plugin()):
        registry.register(plugin)
    return registry
