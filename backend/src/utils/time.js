const config = require('../config/env');

function getZonedParts(date = new Date(), timeZone = config.schedule.timezone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, part.value])
  );

  const year = parts.year;
  const month = parts.month;
  const day = parts.day;
  const hour = Number(parts.hour === '24' ? '0' : parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second);

  return {
    year,
    yy: year.slice(-2),
    month,
    day,
    hour,
    minute,
    second,
    dateKey: `${year.slice(-2)}${month}${day}`,
    isoDate: `${year}-${month}-${day}`,
    monthKey: `${year}-${month}`,
  };
}

function isWithinOperatingHours(date = new Date(), scheduleConfig = config.schedule) {
  if (!scheduleConfig.enforceOperatingHours) {
    return { open: true, hour: getZonedParts(date, scheduleConfig.timezone).hour, enforced: false };
  }
  const { hour } = getZonedParts(date, scheduleConfig.timezone);
  const open = hour >= scheduleConfig.startHour && hour < scheduleConfig.endHour;
  return {
    open,
    hour,
    startHour: scheduleConfig.startHour,
    endHour: scheduleConfig.endHour,
    enforced: true,
  };
}

function formatTicketCode(dateKey, type, seq) {
  const padded = String(seq).padStart(3, '0');
  return `${dateKey}-${type}${padded}`;
}

function zonedMidnightToUtc(year, month, day, timeZone = config.schedule.timezone) {
  const normalized = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  const y = normalized.getUTCFullYear();
  const m = normalized.getUTCMonth() + 1;
  const d = normalized.getUTCDate();

  const guessMs = Date.UTC(y, m - 1, d, 0, 0, 0);
  const parts1 = getZonedParts(new Date(guessMs), timeZone);
  const zonedMs1 = Date.UTC(
    Number(parts1.year),
    Number(parts1.month) - 1,
    Number(parts1.day),
    parts1.hour,
    parts1.minute,
    parts1.second
  );
  const targetMs1 = guessMs - (zonedMs1 - guessMs);

  const parts2 = getZonedParts(new Date(targetMs1), timeZone);
  const zonedMs2 = Date.UTC(
    Number(parts2.year),
    Number(parts2.month) - 1,
    Number(parts2.day),
    parts2.hour,
    parts2.minute,
    parts2.second
  );
  return new Date(guessMs - (zonedMs2 - targetMs1));
}

module.exports = {
  getZonedParts,
  isWithinOperatingHours,
  formatTicketCode,
  zonedMidnightToUtc,
};
