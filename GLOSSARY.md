# Coco

Coco is a local-first to-do app for a single person tracking their work life.

## Language

**Task**:
The atomic unit of work. A Task has a title and optional note; it belongs to at most one Project (otherwise it lives in the Inbox) and may carry Tags, a due date, a priority, and a Checklist.
_Avoid_: Todo, item, to-do

**Project**:
A finite outcome made of Tasks that belongs to exactly one Area. Projects may carry notes and can be completed.
_Avoid_: List, folder

**Area**:
An ongoing responsibility (such as "Client A" or "Admin") that groups Projects. Areas never complete.
_Avoid_: Category, workspace

**Inbox**:
The collection of Tasks not placed in any Project; where unassigned capture lands.
_Avoid_: Unsorted, default list

**Tag**:
An optional, flat, cross-cutting label applied to Tasks; a Tag exists only while at least one Task uses it, and Tag names match case-insensitively.
_Avoid_: Label, category

**Note**:
Freeform Markdown text attached to a Task or Project.
_Avoid_: Description, document

**Checklist**:
An ordered set of text items on a single Task, each independently ticked; a checklist item is not a Task.
_Avoid_: Subtask, nested task

**Priority**:
A Task's rank of importance: None, Low, Medium, or High.
_Avoid_: Urgency, rating

**Due date**:
The optional calendar day (with optional time of day) by which a Task should be done; "Today" and "Overdue" are derived from it.
_Avoid_: Deadline, start date

**Completed**:
The state of a Task that has been finished. Completed Tasks leave active views and can be reopened or permanently deleted.
_Avoid_: Done, closed, archived

**Overdue**:
The state of an open Task whose due date has passed — at the end of the due day when untimed, or once the due time passes when timed.
_Avoid_: Late, past due

**Today**:
The view of open Tasks whose due date is today or already overdue.
_Avoid_: Daily list, today list

**Upcoming**:
The view of open Tasks with a future due date, grouped by day.
_Avoid_: Calendar, schedule

**All Tasks**:
The view of every open Task.
_Avoid_: Anytime
