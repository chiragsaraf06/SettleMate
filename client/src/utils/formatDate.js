export const formatDate = (dateValue) => {
  if (!dateValue) return "—";

  let date;

  // Backend settlement format: DD/MM/YYYY HH:mm:ss
  const sqlDate = String(dateValue).match(
    /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/,
  );

  if (sqlDate) {
    const [, day, month, year, hours, minutes, seconds, ms = "0"] = sqlDate;

    // Backend uses UTC_TIMESTAMP(), so interpret this value as UTC.
    date = new Date(
      Date.UTC(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hours),
        Number(minutes),
        Number(seconds),
        Number(ms.padEnd(3, "0")),
      ),
    );
  } else {
    // ISO timestamps, including those ending in Z
    date = new Date(dateValue);
  }

  if (Number.isNaN(date.getTime())) {
    return "Invalid date";
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const get = (type) => parts.find((part) => part.type === type)?.value;

  const milliseconds = String(date.getUTCMilliseconds()).padStart(3, "0");

  return `${get("day")}-${get("month")}-${get("year")} ${get("hour")}:${get("minute")}:${get("second")}.${milliseconds} IST`;
};
