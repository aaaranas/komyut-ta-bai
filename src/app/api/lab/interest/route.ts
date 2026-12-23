import { requireLabAccess } from "@/server/access";
import { handle, HttpError, json } from "@/server/http";
import { deleteInterest, interestOpen, type InterestSignup } from "@/server/interest";
import { store } from "@/server/store";

/** Interest sign-ups, used only to invite participants. */
export async function GET(request: Request) {
  return handle(async () => {
    await requireLabAccess(request);
    return json({ open: interestOpen(), signups: await store.listDocuments<InterestSignup>("interest") });
  });
}

/** Delete one sign-up (`?id=`), or every one with `?id=all`. */
export async function DELETE(request: Request) {
  return handle(async () => {
    const actor = await requireLabAccess(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) throw new HttpError(400, "id is required.");
    return json(await deleteInterest(id === "all" ? null : id, actor));
  });
}
