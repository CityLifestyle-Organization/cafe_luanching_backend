const express = require("express");
const router = express.Router();

const upload = require("../middlewares/upload.middleware");
const { protect } = require("../middlewares/auth.middleware");

const eventController = require("../controllers/event.controller");

// Create / Edit Event send up to 5 pictures: the event "image" and the 4
// "Messages & Pass design" pictures. The old `upload.single("image")` made
// multer reject every other field with "Unexpected field" (= the Create Event
// error) and also never handed the files to eventService (which reads them
// from a { fieldName: [file] } object, i.e. req.files).
const eventUpload = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "passBgDesktop", maxCount: 1 },
  { name: "passBgMobile", maxCount: 1 },
  { name: "passLogo", maxCount: 1 },
  { name: "rsvpLogo", maxCount: 1 },
  { name: "passDesign", maxCount: 1 },
]);

const {
  createEventValidation,
  updateEventValidation,
  deleteEventValidation,
  validate,
} = require("../validators/event.validator");

// Create Event
router.post(
  "/create",
  protect,
  eventUpload,
  createEventValidation,
  validate,
  eventController.createEvent
);

// Get All Events
router.get(
  "/get-all-events",
  protect,
  eventController.getAllEvents
);

// Get Event By Id
router.get(
  "/:id",
  protect,
  eventController.getEventById
);

// Update Event
router.put(
  "/:id/update",
  protect,
  eventUpload,
  updateEventValidation,
  validate,
  eventController.updateEvent
);

// Delete Event
// Body must include { email, password } for the currently authenticated
// Admin — verified in eventController.deleteEvent before the existing
// delete transaction runs.
router.delete(
  "/:id/delete",
  protect,
  deleteEventValidation,
  validate,
  eventController.deleteEvent
);

// Change Event Status
router.patch(
  "/:id/status",
  protect,
  eventController.changeEventStatus
);
module.exports = router;