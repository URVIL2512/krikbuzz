export function surname(name: string): string {
  return name.split(' ').at(-1) ?? name;
}

export function shortName(name: string): string {
  const [first, ...rest] = name.split(' ');
  return rest.length > 0 ? `${first[0]}. ${rest.join(' ')}` : name;
}

export function ballLabel(over: number, ball: number): string {
  return `${over - 1}.${ball}`;
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function dateTime(value: string | number): string {
  return new Date(value).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
