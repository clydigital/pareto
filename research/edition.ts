import {createHash} from "node:crypto";
import type {Edition} from "./edition-contract.ts";
export * from "./edition-contract.ts";
export function editionHash(e:Edition){return createHash("sha256").update(JSON.stringify(e)).digest("hex");}
