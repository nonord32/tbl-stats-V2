// src/app/labs/reels/[slug]/page.tsx
// Pilot: a fighter's highlight reel, played from TBL's own YouTube streams.
// Hidden (noindex, not linked anywhere) until TBL approves clip use.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { calcFighterStreak, getAllData, getFighterBySlug } from '@/lib/data';
import { getReel } from '@/lib/reels';
import { getTeamColorByName } from '@/lib/teams';
import { ReelPlayer } from './ReelPlayer';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Highlight reel (preview)',
  robots: { index: false, follow: false },
};

export default async function ReelPage({ params }: { params: { slug: string } }) {
  const result = await getFighterBySlug(params.slug);
  if (!result) notFound();
  const { fighter, regular, history } = result;
  // Regular season only, like the standings and the public API.
  const s = regular ?? fighter;
  const streak = calcFighterStreak(history.filter((h) => h.phase !== 'playoffs'));
  const fighterId = (await getAllData()).fighterIds?.[fighter.slug] ?? null;
  const clips = getReel(fighterId, history);
  if (clips.length === 0) notFound();

  return (
    <ReelPlayer
      name={fighter.name}
      team={fighter.team}
      color={getTeamColorByName(fighter.team)}
      weightClass={fighter.weightClass}
      stats={[
        { label: 'Record', value: s.record },
        { label: 'Net points', value: `${s.netPts >= 0 ? '+' : ''}${s.netPts}` },
        { label: 'KO/TKO', value: String(s.koTko) },
        { label: 'Streak', value: streak || '-' },
      ]}
      clips={clips}
      profileHref={`/fighters/${fighter.slug}`}
    />
  );
}
