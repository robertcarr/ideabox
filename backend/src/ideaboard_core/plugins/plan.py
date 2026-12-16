"""The Project plan item (backend half): tasks on a timeline, shown as a Gantt chart.

Frontend: frontend/src/plugins/plan/ (the chart is SVAR React Gantt). Dates are calendar days
(YYYY-MM-DD); a task runs from its start day to its end day. Links say which task waits for which
("e2s": the target starts when the source ends). The limits keep a full plan well under the item
size cap, and every link and parent must point at a task in the same plan.
"""

from datetime import date
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .base import ItemModel, KindSpec, Plugin

TaskId = Annotated[str, Field(min_length=1, max_length=40)]


class PlanTask(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: TaskId
    text: str = Field(default="", max_length=120)
    start: date
    end: date
    progress: int = Field(default=0, ge=0, le=100)
    type: Literal["task", "milestone", "summary"] = "task"
    parent: TaskId | None = None

    @model_validator(mode="after")
    def _ends_after_it_starts(self) -> "PlanTask":
        if self.end < self.start:
            raise ValueError(f"Task {self.id!r} ends before it starts.")
        return self


class PlanLink(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: TaskId
    source: TaskId
    target: TaskId
    type: Literal["e2s", "s2s", "e2e", "s2e"] = "e2s"


class Plan(ItemModel):
    kind: Literal["plan"]
    title: str = Field(default="", max_length=200)
    tasks: list[PlanTask] = Field(default_factory=list, max_length=150)
    links: list[PlanLink] = Field(default_factory=list, max_length=300)

    @model_validator(mode="after")
    def _points_at_its_own_tasks(self) -> "Plan":
        ids = [t.id for t in self.tasks]
        if len(set(ids)) != len(ids):
            raise ValueError("Two tasks have the same id.")
        known = set(ids)
        for t in self.tasks:
            if t.parent is not None and (t.parent not in known or t.parent == t.id):
                raise ValueError(f"Task {t.id!r} is under a task that is not in this plan.")
        for link in self.links:
            if link.source not in known or link.target not in known or link.source == link.target:
                raise ValueError(f"Link {link.id!r} must join two different tasks of this plan.")
        return self


def plan_details(item: dict[str, Any]) -> dict[str, Any]:
    """The plan at a glance for the AI: its span, progress, and each task with dates (text_fields hold the names)."""
    tasks = item.get("tasks", [])
    if not tasks:
        return {"tasks": 0}
    days = [(str(t["start"]), str(t["end"])) for t in tasks]
    return {
        "tasks": len(tasks),
        "from": min(s for s, _ in days),
        "to": max(e for _, e in days),
        "progress": round(sum(int(t.get("progress", 0)) for t in tasks) / len(tasks)),
        "schedule": [
            {
                "task": t.get("text", ""),
                "start": str(t["start"]),
                "end": str(t["end"]),
                "progress": t.get("progress", 0),
            }
            for t in tasks[:60]
        ],
        "dependencies": len(item.get("links", [])),
    }


def plan_plugin() -> Plugin:
    return Plugin(
        id="ideaboard.plan",
        name="Project plan",
        version="1.0.0",
        # "tasks" is read for the task names (item_text reads each task's "text").
        kinds=[KindSpec("plan", Plan, ("title", "tasks"), details=plan_details)],
    )
