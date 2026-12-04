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

module.exports = {
  getZonedParts,
  isWithinOperatingHours,
  formatTicketCode,
};
