import { Controller, Get, Patch } from "@nestjs/common";
import { Types } from "mongoose";
import { allowanceInput, platformSettingsInput, type AllowanceInput, type PlatformSettingsInput } from "@veenix/shared";
import { Platform } from "../common/decorators";
import { OidParam } from "../common/oid";
import { ZBody } from "../common/zod";
import { UsageService } from "./usage.service";

@Controller("platform")
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Platform() @Get("usage") report() { return this.usage.report(); }
  @Platform() @Patch("firms/:orgId/allowance") allowance(@OidParam("orgId") orgId: Types.ObjectId, @ZBody(allowanceInput) b: AllowanceInput) {
    return this.usage.setAllowance(orgId, b.allowanceMicros);
  }
  @Platform() @Patch("settings") settings(@ZBody(platformSettingsInput) b: PlatformSettingsInput) { return this.usage.setBudget(b.openaiMonthlyBudgetMicros); }
}
