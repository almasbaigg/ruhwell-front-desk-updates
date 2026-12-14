// Sender for scheduled and held texts (the outbox's "text" kind). Each patient's own state is saved in the item as soon
// as it's known: sent (never again) or "not sure" (never again on its own; a person checks). Only patients known not to
// have been sent are tried again. If a result can't be saved, it stops and calls the whole item "not sure".
module.exports = ({ outbox, sendTexts, sendsScheduledTexts, clearChangesFor }) => async (p, item) => {
        // Each patient's own state is saved in the item as soon as it's known: sent (never again) or "not sure"
        // (never again on its own; a person checks). Only patients known not to have been sent are tried again.
        if (!sendsScheduledTexts()) return { ok: false, code: 'OTHER_COMPUTER', error: "Scheduled texts go out from Maria's Mac. Send it now or cancel it." };
        const todo = (p.items || []).filter((x) => !x.sentAt && !x.uncertainAt && !x.skippedAt);
        const mark = (d) => { const cur = outbox.get(item.id); if (!cur) throw Object.assign(new Error("The schedule couldn't be saved"), { code: 'LOCKED' });
          const items = cur.payload.items.map((x) => ((d.rid ? x.rid === d.rid : x.phone === d.phone && x.message === d.message) && !x.sentAt && !x.uncertainAt ? { ...x, ...(d.ok ? { sentAt: new Date().toISOString() } : d.code === 'DUPLICATE' ? { skippedAt: new Date().toISOString() } : { uncertainAt: new Date().toISOString() }) } : x));
          if (!outbox.setPayload(item.id, { ...cur.payload, items })) throw Object.assign(new Error("The schedule couldn't be saved"), { code: 'LOCKED' }); };
        let saveFailed = false;
        const res = await sendTexts(todo, (d) => { if (d.last && (d.last.ok || d.last.code === 'UNCERTAIN' || d.last.code === 'DUPLICATE')) { try { mark(d.last); } catch { saveFailed = true; } } }, { respectQuiet: item.respectQuiet !== false, queued: true, stopIf: () => saveFailed });
        try { clearChangesFor(res); } catch {}   // scheduled texts answer schedule changes too
        const ok = res.filter((r) => r.ok).length, unsure = res.filter((r) => r.code === 'UNCERTAIN'), out = res.find((r) => r.code === 'SIGNED_OUT' || r.code === 'LOCKED' || r.code === 'NO_STOP_CHECK'), held = res.some((r) => r.held);
        const total = (p.items || []).length, doneBefore = (p.items || []).filter((x) => x.sentAt).length;   // sent before, not counting "not sure" (3.9.7)
        // The result of a text that went out couldn't be saved: stop here and let a person look (never resend).
        if (saveFailed) return { ok: false, code: 'UNCERTAIN', error: `${doneBefore + ok} of ${total} sent, but the app couldn't save which ones. Check Sent before sending again.` };
        if (held && !res.some((r) => !r.ok && !r.held)) return { ok: false, code: 'HELD', error: 'Waiting for sending hours' };
        // Tried again later (sent and not-sure patients are skipped). Any "not sure" ones are named in the message so they
        // stay visible even if the retries run out (3.9.6).
        const unsureSoFar = ((outbox.get(item.id) || item).payload.items || []).filter((x) => x.uncertainAt).length;
        if (out) return { ok: false, code: out.code === 'LOCKED' ? 'LOCKED' : out.code === 'NO_STOP_CHECK' ? 'OFFLINE' : 'SIGNED_OUT', error: `${doneBefore + ok} of ${total} sent · ${out.error}${unsureSoFar ? ` · ${unsureSoFar} not confirmed, check Sent` : ''}` };   // tried again later; sent and not-sure patients are skipped
        const unsureAll = (outbox.get(item.id) || item).payload.items.filter((x) => x.uncertainAt).length || unsure.length;
        if (unsureAll) return { ok: false, code: 'UNCERTAIN', error: `${unsureAll} not confirmed. Check Sent before sending again.`, partial: res.map((r) => ({ name: r.name, ok: r.ok, error: r.error })) };
        return { ok: ok === res.length, error: ok === res.length ? '' : `${doneBefore + ok} of ${total} sent`, partial: ok < res.length ? res.map((r) => ({ name: r.name, ok: r.ok, error: r.error })) : undefined };
      };
