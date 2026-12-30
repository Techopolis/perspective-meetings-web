import { createHandler } from "../../../../../server/api";

export const dynamic = "force-dynamic";
export const GET = createHandler("profile");
export const PATCH = createHandler("saveProfile");
