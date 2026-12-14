// services/inviteTextAlso.service.js
//
// "Also send the text message": after the invitation card (Invitation Cards page, and the
// Invitation QR Cards page) a plain TEXT template can go to the same guest as a second
// WhatsApp message. The text template is the one of the ACTIVE EVENT
// (Create / Edit Event -> tab 2 -> "Invite Cards - text only"), else the .env one:
//   CHATBOX_INVITE_TEXT_TEMPLATE_NAME / CHATBOX_INVITE_TEXT_TEMPLATE_LANGUAGE
const AppError = require("../utils/AppError");
const whatsappService = require("./whatsapp.service");
const { getDefaultEvent } = require("../utils/defaultEvent");
const { resolveWaVars, DEFAULT_INVITE_TEXT_VARS } = require("../utils/waTemplateVars");
const { buildEventVarMap, getEventTemplate } = require("../utils/eventWaVars");

const cleanName = (name) =>
  String(name || "").replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 60) || "Guest";

// Throws a clear message when no text template is set, so nothing is sent half way.
const getAlsoTextTemplate = async () => {
  let event = null;
  try {
    event = await getDefaultEvent();
  } catch (error) {
    console.error("Invite text message: could not read the active event:", error?.message || error);
  }

  const own = event ? getEventTemplate(event, "InviteText") : null;
  if (own) return { name: own.name, language: own.language, event };

  const name = String(process.env.CHATBOX_INVITE_TEXT_TEMPLATE_NAME || "").trim();
  if (!name) {
    throw new AppError(
      'No text message is set. Fill "Invite Cards - text only" in Create / Edit Event (tab 2) with an approved text template, or untick "Also send text message".',
      400
    );
  }
  return {
    name,
    language: String(process.env.CHATBOX_INVITE_TEXT_TEMPLATE_LANGUAGE || "en").trim(),
    event: null,
  };
};

// Sends the text template to the guest. A failure is re-thrown with a clear prefix, because the
// card itself has already gone out by then.
const sendAlsoText = async (guest, text) => {
  const name = cleanName(guest.name);
  const bodyParams = text.event
    ? resolveWaVars(text.event.waInviteTextVars, DEFAULT_INVITE_TEXT_VARS, buildEventVarMap({ event: text.event, name }))
    : [name];

  try {
    await whatsappService.sendTemplateMessage({
      phone: guest.mobileNumber,
      templateName: text.name,
      languageCode: text.language,
      bodyParams,
    });
  } catch (err) {
    err.message = `Card sent, but the text message failed: ${err?.message || "error"}`;
    throw err;
  }
};

module.exports = { getAlsoTextTemplate, sendAlsoText };