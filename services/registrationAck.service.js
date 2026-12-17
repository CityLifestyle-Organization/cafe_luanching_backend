const whatsappService = require("./whatsapp.service");
const { toReferenceList } = require("../utils/splitReferences");
const Event = require("../models/event.model");
const { notRunEvent } = require("../utils/runEvent");
const { resolveWaVars, DEFAULT_REGISTRATION_VARS } = require("../utils/waTemplateVars");
const { buildEventVarMap, getEventTemplate } = require("../utils/eventWaVars");

// "Registration received" WhatsApp message, sent right after someone submits
// the public form - both the normal form (/city-lifestyle) and a
// "Share Form Link" form.
//
// WhatsApp template body (category: Utility, language: English):
//
//   Dear {{1}},
//
//   Your registration for PARV 6.0 by City Toppers has been successfully received.
//
//   Invited By: {{2}}
//
//   Your Entry QR Code will be shared with you shortly on this WhatsApp number.
//
//   Regards,
//   Team City Toppers
//
//   {{1}} = the person's name
//   {{2}} = the person's Reference (who invited them). On a Share Form Link
//           this is the link's name; on the normal form it is what the
//           person typed. Several references are joined with ", ".
//
// .env:
//   CHATBOX_REGISTRATION_TEMPLATE_NAME=<approved template name>
//   CHATBOX_REGISTRATION_TEMPLATE_LANGUAGE=en
//
// EVENT NAME FROM THE ACTIVE EVENT (optional, nothing breaks without it):
// the text above has "PARV 6.0 by City Toppers" typed into the template. To
// have the name follow the active event, approve a second template where that
// part is a variable and set its name in .env:
//
//   Dear {{1}},
//
//   Your registration for {{2}} has been successfully received.
//
//   Invited By: {{3}}
//
//   Your Entry QR Code will be shared with you shortly on this WhatsApp number.
//
//   Regards,
//   Team City Toppers
//
//   CHATBOX_REGISTRATION_EVENT_TEMPLATE_NAME=<approved template name>
//   CHATBOX_REGISTRATION_EVENT_TEMPLATE_LANGUAGE=en   (optional, falls back to the one above)
//
// {{2}} = title of the active event (same rule as the dashboard's "Active
// Event (Default)": the running event, else the last one that ended). If that
// setting is empty, or no active event is found, the original template above
// is sent exactly as before.
//
// This is a courtesy message: it NEVER blocks or fails the form submit.

// The public form is open to anyone, so one number can receive at most one of
// these messages per window (stops someone using the form to spam a number).
const WINDOW_MS = 10 * 60 * 1000;
const recentlySent = new Map(); // phone -> timestamp

const cleanName = (value) =>
  String(value || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 60) || "Guest";

// {{2}} "Invited By". WhatsApp rejects empty variables, so fall back to "-".
const cleanInvitedBy = (references) => {
  const list = toReferenceList(Array.isArray(references) ? references : [references]);
  return (
    list
      .join(", ")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim()
      .slice(0, 100) || "-"
  );
};

// Same rule the admin panel uses for "Active Event (Default)": among active
// events, the running one (earliest start), else the one that ended last.
// Let's Run is not a PARV-style event, so it is left out. Never throws.
const getActiveEvent = async () => {
  try {
    const now = Date.now();
    const events = await Event.find({ isActive: true, ...notRunEvent() })
      .lean();
    const ends = (e) => (e.endDateTime ? new Date(e.endDateTime).getTime() : null);
    const running = events
      .filter((e) => ends(e) !== null && ends(e) >= now)
      .sort((a, b) => new Date(a.startDateTime || 0) - new Date(b.startDateTime || 0))[0];
    const picked =
      running ||
      events
        .filter((e) => ends(e) !== null && ends(e) < now)
        .sort((a, b) => ends(b) - ends(a))[0];
    return picked || null;
  } catch (error) {
    console.error("[RegistrationAck] Could not read the active event:", error?.message || error);
    return null;
  }
};

const cleanTitle = (value) =>
  String(value || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 60);

const sendRegistrationAck = async ({ name, phone, references }) => {
  let key = "";
  try {
    // A template saved on the active event (Create / Edit Event -> Messages) wins
    // over the .env one.
    const event = await getActiveEvent();
    const eventOwn = getEventTemplate(event, "Registration");
    const templateName = String(process.env.CHATBOX_REGISTRATION_TEMPLATE_NAME || "").trim();

    if (!eventOwn && !templateName) {
      console.warn(
        "[RegistrationAck] NOT SENT: set the Registration template on the event, or CHATBOX_REGISTRATION_TEMPLATE_NAME in the server environment."
      );
      return false;
    }
    if (!phone || !String(phone).trim()) {
      console.warn("[RegistrationAck] NOT SENT: no WhatsApp number in the form.");
      return false;
    }

    key = String(phone).replace(/\D/g, "").slice(-10);
    const now = Date.now();
    for (const [k, t] of recentlySent) if (now - t > WINDOW_MS) recentlySent.delete(k);
    if (recentlySent.has(key)) {
      console.warn(
        `[RegistrationAck] SKIPPED: ${key} already got this message in the last 10 minutes (anti-spam).`
      );
      return false;
    }
    recentlySent.set(key, now);

    // Event-name template (3 variables) when it is set AND an active event
    // exists; otherwise the original 2-variable template, unchanged.
    const eventTemplateName = String(
      process.env.CHATBOX_REGISTRATION_EVENT_TEMPLATE_NAME || ""
    ).trim();
    const eventName = eventTemplateName ? cleanTitle(event?.title) : "";
    const useEventTemplate = Boolean(eventTemplateName && eventName);

    const languageCode = String(
      (useEventTemplate && process.env.CHATBOX_REGISTRATION_EVENT_TEMPLATE_LANGUAGE) ||
        process.env.CHATBOX_REGISTRATION_TEMPLATE_LANGUAGE ||
        "en"
    ).trim();

    // The number of values MUST equal the number of {{variables}} in the
    // approved template, or WhatsApp rejects it (error 132000).
    //   event's own:    the list saved on the event
    //   original:       {{1}} name  {{2}} invited by (reference)
    //   event template: {{1}} name  {{2}} active event  {{3}} invited by
    let message;
    if (eventOwn) {
      const map = buildEventVarMap({ event, name: cleanName(name), invitedBy: cleanInvitedBy(references) });
      message = {
        templateName: eventOwn.name,
        languageCode: eventOwn.language,
        bodyParams: resolveWaVars(event.waRegistrationVars, DEFAULT_REGISTRATION_VARS, map),
      };
    } else {
      message = {
        templateName: useEventTemplate ? eventTemplateName : templateName,
        languageCode,
        bodyParams: useEventTemplate
          ? [cleanName(name), eventName, cleanInvitedBy(references)]
          : [cleanName(name), cleanInvitedBy(references)],
      };
    }

    await whatsappService.sendTemplateMessage({ phone, ...message });
    console.log(
      `[RegistrationAck] SENT to ${key} using template "${message.templateName}" with ${message.bodyParams.length} values.`
    );
    return true;
  } catch (error) {
    // A failed send must NOT block the number: let it retry straight away.
    if (key) recentlySent.delete(key);
    console.error("[RegistrationAck] FAILED:", error?.message || error);
    return false;
  }
};

module.exports = { sendRegistrationAck };