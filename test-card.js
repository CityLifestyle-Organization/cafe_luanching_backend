require("dotenv").config();
const fs = require("fs");

const { CHATBOX_BASE_URL: base, CHATBOX_PHONE_NUMBER_ID: id, CHATBOX_API_KEY: key } = process.env;

const post = async (path, body, headers = {}) => {
  const res = await fetch(`${base}/${id}/${path}`, {
    method: "POST",
    headers: { apikey: key, ...headers },
    body,
  });
  const text = await res.text();
  console.log(path, res.status, text);
  return JSON.parse(text);
};

(async () => {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("sheet", new Blob([fs.readFileSync("card.jpg")], { type: "image/jpeg" }), "card.jpg");

  const media = await post("media", form);
  const mediaId = media.response?.id;
  if (!mediaId) return;

  await post("messages", JSON.stringify({
    messaging_product: "whatsapp",
    to: "919904823561",
    type: "template",
    template: {
      name: "invition_card_template",
      language: { code: "en" },
      components: [
        { type: "header", parameters: [{ type: "image", image: { id: mediaId } }] },
        { type: "body", parameters: [{ type: "text", text: "mensi" }] },
      ],
    },
  }), { "Content-Type": "application/json" });
})().catch((e) => console.log("ERROR:", e.message));