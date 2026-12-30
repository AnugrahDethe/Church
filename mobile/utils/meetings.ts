const prefix = 'Join in Faithly · Meeting code: ';

export function meetingId(input: string): string | null {
  const code = input.trim().replace(prefix, '').trim();
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(code) ? code.toLowerCase() : null;
}

export function isMeetingInvite(message: string, id: string) {
  return !!id && message === prefix + id && meetingId(id) === id;
}
