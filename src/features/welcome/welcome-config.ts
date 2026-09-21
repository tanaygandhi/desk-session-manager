/** Founder contact rows shown in the first-login welcome dialog.
 *  A row with an empty value is hidden, so nothing broken ever ships. */
export const FOUNDER_NAME = "Tanay";

export const FOUNDER_LINKS = {
  /** Phone number to call, e.g. "+919876543210". */
  call: "+919324175074",
  /** Opens a WhatsApp chat with the founder, pre-filled to ask for a group. */
  whatsappGroup: `https://wa.me/919324175074?text=${encodeURIComponent("Hi! I want to create a group for BYOB")}`,
  /** Support / founder email address. */
  email: "",
};
