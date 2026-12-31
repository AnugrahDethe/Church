const prefixes = ['Join in MyChurchly · Meeting code: ', 'Join in Faithly · Meeting code: '];

export function meetingId(input: string): string | null {
  const text = input.trim();
  const prefix = prefixes.find(value => text.startsWith(value));
  const code = prefix ? text.slice(prefix.length).trim() : text;
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(code) ? code.toLowerCase() : null;
}

export function isMeetingInvite(message: string, id: string) {
  return !!id && prefixes.some(prefix => message === prefix + id) && meetingId(id) === id;
}
