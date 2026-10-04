import {
  customerUser,
  customerProfile,
  customerOrders,
  customerSignIn,
  customerSignOut,
  saveCustomerAddress,
} from "@/lib/customer-accounts";
import {
  checkOrigin,
  readJson,
  rateLimit,
  errorResponse,
  HttpError,
} from "@/lib/security";
import { isLocal } from "@/lib/config";
export async function GET() {
  try {
    const user = await customerUser();
    return Response.json(
      user
        ? {
            user,
            address: await customerProfile(user),
            orders: await customerOrders(user),
            local: isLocal(),
          }
        : { user: null, local: isLocal() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request, true);
    await rateLimit(request, "customer-login", 10);
    return Response.json(await customerSignIn(await readJson(request, 3000)));
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PUT(request: Request) {
  try {
    checkOrigin(request, true);
    const user = await customerUser();
    if (!user) throw new HttpError("Please sign in.", 401);
    return Response.json(
      {
        address: await saveCustomerAddress(user, await readJson(request, 4000)),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function DELETE(request: Request) {
  try {
    checkOrigin(request, true);
    await customerSignOut();
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
