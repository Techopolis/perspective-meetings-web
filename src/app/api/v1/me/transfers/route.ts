import { createHandler } from "../../../../../server/api";

export const dynamic = "force-dynamic";
export const GET = createHandler("transfers");
export const POST = createHandler("recordTransfer");
