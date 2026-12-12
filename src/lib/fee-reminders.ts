/** Update known payment instructions in queued reminders without altering stored history. */
export function withCurrentFeeReminderMessage<T extends { deliveryStatus: string; message: string }>(reminder: T): T {
  if (reminder.deliveryStatus !== "TO_SEND") return reminder;

  const message = reminder.message
    .replace(/Please settle immediately via UPI or the School Fees Portal to avoid late fine escalation\.$/i,
      "Please pay at the school fee counter as soon as possible to avoid further late fees.")
    .replace(/Please (?:clear dues via UPI or the Fees Portal|pay via UPI or Fees Portal)\.$/i,
      "Please pay at the school fee counter.")
    .replace(/Pay conveniently via UPI or the Fees Portal\.$/i,
      "Please pay at the school fee counter by the due date.")
    .replace(/कृपया शीघ्र UPI या विद्यालय पोर्टल से भुगतान करें।$/,
      "कृपया विद्यालय के शुल्क काउंटर पर शीघ्र भुगतान करें।");

  return message === reminder.message ? reminder : { ...reminder, message };
}
