import { Controller, Delete, Post, Put } from "@nestjs/common";
import { Types } from "mongoose";
import { voCloseInput, voInput, voSignedInput, type VoInput } from "@veenix/shared";
import { Can } from "../common/decorators";
import { OidParam } from "../common/oid";
import { ZBody } from "../common/zod";
import { VariationsService } from "./variations.service";

type Id = Types.ObjectId;
type Svc = VariationsService;

@Controller()
export class VariationsController {
  constructor(private readonly vos: VariationsService) {}

  @Can("vo:write") @Post("projects/:id/variation-orders") create(@OidParam("id") id: Id, @ZBody(voInput) b: VoInput) { return this.vos.create(id, b); }
  @Can("vo:write") @Put("variation-orders/:id") update(@OidParam("id") id: Id, @ZBody(voInput) b: VoInput) { return this.vos.update(id, b); }
  @Can("vo:write") @Delete("variation-orders/:id") remove(@OidParam("id") id: Id) { return this.vos.remove(id); }
  @Can("vo:write") @Post("variation-orders/:id/withdraw") withdraw(@OidParam("id") id: Id, @ZBody(voCloseInput) b: Parameters<Svc["withdraw"]>[1]) { return this.vos.withdraw(id, b); }
  @Can("vo:record") @Post("variation-orders/:id/send") send(@OidParam("id") id: Id) { return this.vos.send(id); }
  @Can("vo:record") @Post("variation-orders/:id/accept") accept(@OidParam("id") id: Id, @ZBody(voSignedInput) b: Parameters<Svc["accept"]>[1]) { return this.vos.accept(id, b); }
  @Can("vo:record") @Post("variation-orders/:id/reject") reject(@OidParam("id") id: Id, @ZBody(voCloseInput) b: Parameters<Svc["reject"]>[1]) { return this.vos.reject(id, b); }
}
