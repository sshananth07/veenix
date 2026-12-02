import { Controller, Get } from "@nestjs/common";
import { Platform } from "../common/decorators";
import { checkServices } from "../ops/health";

@Controller("platform/health")
export class PlatformHealthController {
  @Platform() @Get() list() { return checkServices(); }
}
