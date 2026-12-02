import { Controller, Get, Res } from "@nestjs/common";
import type { Response } from "express";
import { Public } from "./common/decorators";
import { checkServices } from "./ops/health";

@Controller("health")
export class HealthController {
  /** For an external uptime monitor: 503 when a required service is down. No detail, since anyone can call it. */
  @Public()
  @Get()
  async get(@Res({ passthrough: true }) res: Response) {
    const ok = (await checkServices()).every((s) => s.up || !s.required);
    if (!ok) res.status(503);
    return { ok };
  }
}
