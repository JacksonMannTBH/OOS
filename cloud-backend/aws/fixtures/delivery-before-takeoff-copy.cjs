async function deliver(db, id, send) {
  return db.transaction(async (tx) => {
    const d6 = await one(
      tx,
      `select d.status,p.id as endpoint_id,p.endpoint,p.transport,p.enabled and s.enabled as enabled,s.state_code as preference,s.excluded_aircraft_by_state as exclusions,e.state_code,e.payload,e.occurred_at
     from notification_deliveries d join notification_events e on e.id=d.notification_event_id join push_endpoints p on p.id=d.push_endpoint_id
     join notification_subscriptions s on s.push_endpoint_id=p.id where d.id=$1 for update of d,p,s`,
      [id]
    );
    if (!d6 || !["pending", "failed"].includes(d6.status)) return;
    const tail = d6.payload.tail;
    let status = "expired";
    if (d6.enabled && d6.transport === "fcm" && d6.preference === d6.state_code && !d6.exclusions?.[d6.state_code]?.includes(tail) && Date.now() - new Date(d6.occurred_at) < 18e5) {
      const result = await send(d6.endpoint, {
        title: "Aircraft airborne",
        body: tail + " took flight",
        aircraftTail: tail,
        url: "/map?tail=" + encodeURIComponent(tail),
        tag: "flight-" + id
      });
      if (result === "unregistered")
        await tx.query(
          "update push_endpoints set enabled=false,disabled_at=now() where id=$1",
          [d6.endpoint_id]
        );
      else status = "sent";
    }
    await tx.query(
      "update notification_deliveries set status=$2,attempt_count=attempt_count+1,sent_at=case when $2='sent' then now() end,updated_at=now() where id=$1",
      [id, status]
    );
  });
}

