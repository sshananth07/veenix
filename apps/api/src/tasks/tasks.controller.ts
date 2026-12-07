import { Controller, Delete, Get, Patch, Post, Query } from "@nestjs/common";
import { Types } from "mongoose";
import { taskInput, taskPatchInput, type TaskInput, type TaskPatchInput } from "@veenix/shared";
import { Can } from "../common/decorators";
import { OidParam, oid } from "../common/oid";
import { ZBody } from "../common/zod";
import { TasksService } from "./tasks.service";

@Controller("tasks")
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  /** My tasks, a project's tasks with ?projectId=, or the Tasks board with ?board=mine|team. */
  @Can() @Get() list(@Query("projectId") projectId?: string, @Query("board") board?: string) {
    if (projectId) return this.tasks.listForProject(oid(projectId));
    if (board === "mine" || board === "team") return this.tasks.board(board);
    return this.tasks.listMine();
  }
  @Can("task:write") @Get("assignees") assignees() { return this.tasks.assignees(); }
  @Can("task:write") @Post() create(@ZBody(taskInput) b: TaskInput) { return this.tasks.create(b); }
  @Can("task:write") @Patch(":id") update(@OidParam("id") id: Types.ObjectId, @ZBody(taskPatchInput) b: TaskPatchInput) { return this.tasks.update(id, b); }
  @Can() @Post(":id/complete") complete(@OidParam("id") id: Types.ObjectId) { return this.tasks.complete(id); }
  @Can("task:write") @Delete(":id") remove(@OidParam("id") id: Types.ObjectId) { return this.tasks.remove(id); }
}
