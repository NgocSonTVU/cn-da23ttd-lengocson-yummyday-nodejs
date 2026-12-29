'use strict';
// Never expose usernames on public review APIs: new users' usernames are phone numbers.
function publicReviewerName(fullName) {
  const name = typeof fullName === 'string' ? fullName.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 150) return 'Thành viên YummyDay';
  // Avoid accidentally rendering a phone number when entered as a display name.
  if (/(?:\+?84|0)[\s().-]*[35789](?:[\s().-]*\d){8}/.test(name) || /@/.test(name)) {
    return 'Thành viên YummyDay';
  }
  return name;
}
module.exports = {publicReviewerName};
