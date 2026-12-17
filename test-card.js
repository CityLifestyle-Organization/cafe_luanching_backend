require("dotenv").config();
const { sendMediaTemplateMessage } = require("./services/whatsapp.service");

sendMediaTemplateMessage({
  phone: "919904823561",
  templateName: "invition_card_template",
  languageCode: "en",
  imageUrl: "https://whatsappdata.s3.ap-south-1.amazonaws.com/userMedia/ca2c5be3f070cbad8bbedaec9e4f5312/invitecard.png",
  bodyParams: ["mensi"],
})
  .then(() => console.log("Request accepted"))
  .catch((e) => console.log("ERROR:", e.message));