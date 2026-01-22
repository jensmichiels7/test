import { Client, TablesDB, Query } from "appwrite";

export default async ({ req, res, log, error }) => {
  try {
    if (req.method !== "POST") {
      return res.json({ ok: false, message: "Method not allowed" }, 405);
    }

    const body = req.bodyJson || {};
    const { slotId, serviceId, customerName, customerEmail, customerPhone } = body;

    if (!slotId || !serviceId || !customerName || !customerEmail) {
      return res.json(
        { ok: false, message: "Missing required fields" },
        400
      );
    }

    const client = new Client()
      .setEndpoint(process.env.APPWRITE_ENDPOINT)
      .setProject(process.env.APPWRITE_PROJECT_ID)
      .setKey(process.env.APPWRITE_API_KEY);

    const tablesDB = new TablesDB(client);

    const databaseId = process.env.APPWRITE_DATABASE_ID;
    const slotsTableId = process.env.TABLE_SLOTS_ID;
    const apptsTableId = process.env.TABLE_APPOINTMENTS_ID;

    // 1) Load slot
    const slot = await tablesDB.getRow(databaseId, slotsTableId, slotId);

    if (!slot.isOpen) {
      return res.json({ ok: false, message: "Slot is no longer available" }, 409);
    }

    // 2) Check if appointment already exists for this slot (extra safety)
    const existing = await tablesDB.listRows(databaseId, apptsTableId, [
      Query.equal("slotId", slotId),
      Query.notEqual("status", "cancelled"),
      Query.limit(1)
    ]);

    if (existing.total > 0) {
      // If unique index exists, this is mostly redundant, but still helpful.
      return res.json({ ok: false, message: "Slot already booked" }, 409);
    }

    // 3) Create appointment
    const appointment = await tablesDB.createRow(databaseId, apptsTableId, "unique()", {
      slotId,
      serviceId,
      customerName,
      customerEmail,
      customerPhone: customerPhone || "",
      status: "confirmed",
      startAt: slot.startAt, // handig om in appointments te bewaren
      endAt: slot.endAt
    });

    // 4) Close slot
    await tablesDB.updateRow(databaseId, slotsTableId, slotId, {
      isOpen: false
    });

    return res.json({
      ok: true,
      appointmentId: appointment.$id
    });
  } catch (e) {
    // Als je unique index op slotId hebt, kan hier ook een duplicate error komen bij race conditions
    error(String(e?.message || e));
    return res.json({ ok: false, message: "Booking failed" }, 500);
  }
};
