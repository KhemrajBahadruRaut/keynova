type NamedMember = { name: string };

const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);

function lastName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? "";

  const finalPart = parts.at(-1)!.replace(/[.,]/g, "").toLowerCase();
  return NAME_SUFFIXES.has(finalPart) ? parts.at(-2)! : parts.at(-1)!;
}

/**
 * Keep the four manually ranked profiles in place and alphabetize the rest.
 * The caller supplies the ranking field because the public and admin APIs use
 * different property names for it.
 */
export function orderTeamMembers<T extends NamedMember>(
  members: T[],
  getPriority: (member: T) => number,
): T[] {
  const ranked = [...members].sort(
    (a, b) => getPriority(a) - getPriority(b) || a.name.localeCompare(b.name),
  );

  return [
    ...ranked.slice(0, 4),
    ...ranked
      .slice(4)
      .sort(
        (a, b) =>
          lastName(a.name).localeCompare(lastName(b.name), undefined, {
            sensitivity: "base",
          }) ||
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      ),
  ];
}
