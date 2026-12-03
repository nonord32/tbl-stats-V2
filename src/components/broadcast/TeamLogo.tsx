// Small team logo from /public/logos, resolved by any spelling of the team
// name (see src/lib/teams.ts). Renders nothing for an unknown team.
import { getTeamLogoPathByName } from '@/lib/teams';

export function TeamLogo({ team, size = 26, className }: { team: string; size?: number; className?: string }) {
  const src = getTeamLogoPathByName(team.trim());
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className={`bc-logo${className ? ` ${className}` : ''}`}
    />
  );
}
