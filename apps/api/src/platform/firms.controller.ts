import { Controller, Get, Post } from "@nestjs/common";
import { Types } from "mongoose";
import { onboardFirmInput, type OnboardFirmInput } from "@veenix/shared";
import { Platform } from "../common/decorators";
import { OidParam } from "../common/oid";
import { ZBody } from "../common/zod";
import { FirmsService } from "./firms.service";

@Controller("platform/firms")
export class FirmsController {
  constructor(private readonly firms: FirmsService) {}

  @Platform() @Get() list() { return this.firms.list(); }
  @Platform() @Post() onboard(@ZBody(onboardFirmInput) body: OnboardFirmInput) { return this.firms.onboard(body); }
  @Platform() @Post(":orgId/resend-invite") resend(@OidParam("orgId") id: Types.ObjectId) { return this.firms.resendOwnerInvite(id); }
  @Platform() @Post(":orgId/suspend") suspend(@OidParam("orgId") id: Types.ObjectId) { return this.firms.suspend(id); }
  @Platform() @Post(":orgId/reactivate") reactivate(@OidParam("orgId") id: Types.ObjectId) { return this.firms.reactivate(id); }
}
