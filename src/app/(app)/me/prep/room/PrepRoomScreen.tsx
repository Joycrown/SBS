'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConnectionState } from 'livekit-client';
import { CheckCircle2, Clock, Mic, MicOff, PhoneOff, ShieldAlert, VolumeX } from 'lucide-react';
import { Button, Modal, Spinner, useToast } from '@/components/ui';
import { initials } from '@/components/ui/Avatar';
import { formatDate } from '@/lib/domain/calendar';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import type { PrepRoomAccess } from '@/lib/data/repository';
import { TODAY } from '@/lib/domain/clock';
import { sessionLiveState } from '@/lib/domain/prep';
import { silenceReason } from '@/lib/domain/presence';
import { useAudioRoom } from '@/lib/livekit/useAudioRoom';
import { useChurchNow } from '@/lib/hooks/useChurchNow';
import { cn } from '@/lib/utils/cn';

/**
 * Full-screen dark frame for everything that is not the room itself.
 *
 * The room owns the viewport, so a white card floating in it would look like a different app. These
 * states are brief — connecting, a refusal, a summary after leaving — and share its surface.
 */
function RoomFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh items-center justify-center bg-slate-900 px-6">
      <div className="max-w-sm text-center">{children}</div>
    </div>
  );
}

/** The way back. Outside the room there is no control bar, so the exit has to be explicit. */
function RoomExit({ router }: { router: ReturnType<typeof useRouter> }) {
  return (
    <Button className="mt-6" variant="outline" onClick={() => router.push('/me/prep')}>
      Back to prep class
    </Button>
  );
}

export function PrepRoomScreen() {
  const repository = useMemo(() => getRepository(), []);
  const router = useRouter();
  const { notify } = useToast();

  const [access, setAccess] = useState<PrepRoomAccess | null>(null);
  const [isSuperAdmin, setSuperAdmin] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLeaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [isTogglingLive, setTogglingLive] = useState(false);

  const room = useAudioRoom(access?.session.id ?? null);
  const live = access === null ? null : sessionLiveState(access.session);
  /*
   * Whether the class's Thursday is still today, by the church's clock. An ended class can be started
   * again until then — ended too early, or by mistake — but not once the day has gone.
   */
  const now = useChurchNow();
  const isClassDay = access !== null && access.session.sessionDate === now.date;
  const canRestart = live === 'ended' && isClassDay;

  /**
   * Connects as soon as eligibility is known.
   *
   * Opening this page is the decision to join, so asking again on arrival was a second tap for an
   * answer already given. Guarded on `prejoin` so leaving the room does not immediately rejoin it.
   */
  useEffect(() => {
    if (access === null || !access.canJoin) return;
    if (room.phase !== 'prejoin' || room.error !== null) return;

    room.join();
  }, [access, room]);

  const load = useCallback(async () => {
    try {
      const [year, session] = await Promise.all([
        repository.getActiveSchoolYear(),
        repository.getSessionUser(),
      ]);
      if (year === null) throw new Error('No active school year');
      if (session === null) throw new Error('Not signed in');

      const next = await repository.getNextPrepSession(year.id, TODAY);
      if (next === null) throw new Error('No prep session scheduled');

      setSuperAdmin(session.roles.includes('super_admin'));
      setAccess(await repository.getPrepRoomAccess(session.profile.id, next.id));
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the prep room'));
    }
  }, [repository]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Polls while the class is not under way, so someone waiting sees it start — or start again —
   * without reloading.
   *
   * Not while live: there is nothing more to learn, and the room's own events carry everything after
   * that. Not once an ended class's day has gone either, since nobody can start it again.
   */
  useEffect(() => {
    if (live !== 'not_started' && !canRestart) return;

    const handle = setInterval(() => void load(), 15_000);
    return () => clearInterval(handle);
  }, [live, canRestart, load]);

  if (loadError !== null) {
    return (
      <RoomFrame>
        <Mic aria-hidden className="mx-auto h-8 w-8 text-slate-500" />
        <h1 className="mt-4 text-base font-semibold text-white">Could not open the prep room</h1>
        <p className="mt-1.5 text-sm text-slate-400">{loadError}</p>
        <RoomExit router={router} />
      </RoomFrame>
    );
  }

  if (access === null) {
    return (
      <RoomFrame>
        <Spinner label="Opening the prep room" />
      </RoomFrame>
    );
  }

  // Eligibility is decided server-side, so a direct URL cannot bypass it. The token endpoint
  // checks it again before minting, in case this screen is ever reached another way.
  if (!access.canJoin) {
    return (
      <RoomFrame>
        <ShieldAlert aria-hidden className="mx-auto h-8 w-8 text-amber-300" />
        <h1 className="mt-4 text-base font-semibold text-white">You cannot join this session</h1>
        <p className="mt-1.5 text-sm text-slate-400">
          The room is open to workers attending online this Thursday, always-remote workers, and
          everyone when the whole workforce meets online.
        </p>
        <RoomExit router={router} />
      </RoomFrame>
    );
  }

  const minutes = Math.floor(room.seconds / 60);

  if (room.phase === 'left') {
    return (
      <RoomFrame>
        {/* No verdict here: the room's own events decide attendance, and this screen cannot know
            what they resolved to. Stating an outcome would be guessing on the server's behalf. */}
        <CheckCircle2 aria-hidden className="mx-auto h-8 w-8 text-emerald-400" />
        <h1 className="mt-4 text-base font-semibold text-white">You have left the room</h1>
        <p className="mt-1.5 text-sm text-slate-400">
          You were online for {minutes} {minutes === 1 ? 'minute' : 'minutes'}.
        </p>
        <p className="mt-3 text-xs text-slate-500">
          Your attendance is recorded from the room itself and will appear on your attendance page.
        </p>
        <RoomExit router={router} />
      </RoomFrame>
    );
  }

  // A failure needs a retry, so it keeps a screen of its own. Success does not: opening the room is
  // the decision, and asking again on arrival was a second tap for the same answer.
  if (room.error !== null) {
    return (
      <RoomFrame>
        <MicOff aria-hidden className="mx-auto h-8 w-8 text-danger" />
        <h1 className="mt-4 text-base font-semibold text-white">Could not join the room</h1>
        <p className="mt-1.5 text-sm text-slate-400">{room.error}</p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Button onClick={room.join}>Try again</Button>
          <Button variant="outline" onClick={() => router.push('/me/prep')}>
            Back to prep class
          </Button>
        </div>
      </RoomFrame>
    );
  }

  if (room.phase === 'prejoin' || room.phase === 'connecting') {
    return (
      <RoomFrame>
        <Spinner label="Joining the prep class" />
        <p className="mt-4 text-sm text-slate-400">You join muted.</p>
      </RoomFrame>
    );
  }

  const isConnected = room.connection === ConnectionState.Connected;

  // The first participant is always the local one, so everyone after it is somebody else.
  const silence = silenceReason({
    isConnected,
    isSelfMuted: room.isMuted,
    others: room.participants.slice(1),
  });

  const count = room.participants.length;

  return (
    /* The whole viewport, laid out like the meeting apps people already use: a header, a stage of
       tiles that fills whatever room is left, and controls pinned to the bottom. `h-dvh` rather than
       `h-screen` so a mobile browser's address bar does not push the controls out of reach. */
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-900">
      <header className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'flex h-2 w-2 shrink-0 rounded-full',
              !isConnected
                ? 'animate-pulse bg-amber-400'
                : live === 'live'
                  ? 'bg-emerald-400'
                  : 'bg-slate-500',
            )}
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">
              {!isConnected
                ? 'Reconnecting'
                : live === 'live'
                  ? 'Class in progress'
                  : live === 'ended'
                    ? 'Class has ended'
                    : 'Waiting to start'}
            </p>
            <p className="truncate text-xs text-slate-400">
              {formatDate(access.session.sessionDate)} · {count}{' '}
              {count === 1 ? 'person' : 'people'}
            </p>
          </div>
        </div>

        {/* Elapsed time only, as any call shows. Attendance is measured from the room's own events,
            so counting down to a threshold on screen was pressure without purpose. */}
        <span className="shrink-0 text-sm font-semibold tabular-nums text-white">
          {String(minutes).padStart(2, '0')}:{String(room.seconds % 60).padStart(2, '0')}
        </span>
      </header>

      {/* The stage takes the remaining height and scrolls on its own, so the controls never move. */}
      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        {/* The session's own state comes first: "waiting for others" is misleading when the class
            has not been started at all. */}
        {live === 'not_started' ? (
          <div className="mx-auto mb-4 flex max-w-2xl items-start gap-2.5 rounded-xl bg-white/5 px-3.5 py-3">
            <Clock aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">The class has not started yet</p>
              <p className="mt-0.5 text-xs text-slate-400">
                {isSuperAdmin
                  ? 'Start it below when you are ready, so everyone waiting can see it is under way.'
                  : 'You can wait here. Your minutes are counting, and this will update when a Super Admin starts it.'}
              </p>
            </div>
          </div>
        ) : live === 'ended' ? (
          <div className="mx-auto mb-4 flex max-w-2xl items-start gap-2.5 rounded-xl bg-white/5 px-3.5 py-3">
            <Clock aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">The class has ended</p>
              <p className="mt-0.5 text-xs text-slate-400">
                {isSuperAdmin && canRestart
                  ? 'If it ended too early, start it again below. Everyone still here will see it resume.'
                  : 'You can leave. Your attendance is already recorded.'}
              </p>
            </div>
          </div>
        ) : silence === null ? null : (
          <div className="mx-auto mb-4 flex max-w-2xl items-start gap-2.5 rounded-xl bg-white/5 px-3.5 py-3">
            <VolumeX aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                {silence === 'alone' ? 'Waiting for others to join' : 'Everyone is muted'}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                {silence === 'alone'
                  ? 'Nobody else is here yet.'
                  : 'Someone at the class needs to unmute for the lesson to reach you.'}{' '}
                Your minutes keep counting.
              </p>
            </div>
          </div>
        )}

        {room.micPermission === 'denied' ? (
          <div className="mx-auto mb-4 flex max-w-2xl items-start gap-2.5 rounded-xl bg-white/5 px-3.5 py-3">
            <MicOff aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Microphone blocked</p>
              <p className="mt-0.5 text-xs text-slate-400">
                You can listen but not speak. Allow the microphone from the padlock beside the
                address bar, then rejoin.
              </p>
            </div>
          </div>
        ) : null}

        {/*
         * Tiles scale with the count rather than a fixed grid: one person alone gets a large tile
         * instead of a small square in an empty field, and a full workforce packs in tightly.
         */}
        <ul
          className={cn(
            'mx-auto grid gap-3',
            count === 1 && 'max-w-sm grid-cols-1',
            count === 2 && 'max-w-2xl grid-cols-1 sm:grid-cols-2',
            count > 2 && count <= 4 && 'max-w-3xl grid-cols-2',
            count > 4 && count <= 9 && 'max-w-5xl grid-cols-2 sm:grid-cols-3',
            count > 9 && 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6',
          )}
        >
          {room.participants.map((participant, index) => {
            const isYou = index === 0;

            return (
              <li
                key={participant.id}
                className={cn(
                  'relative flex aspect-video flex-col items-center justify-center gap-2 rounded-2xl bg-slate-800 transition-shadow',
                  // The speaking ring is how these apps show who has the floor.
                  participant.isSpeaking ? 'ring-2 ring-emerald-400' : 'ring-1 ring-white/5',
                )}
              >
                <span
                  className={cn(
                    'flex items-center justify-center rounded-full font-semibold',
                    count <= 2 ? 'h-20 w-20 text-2xl' : 'h-14 w-14 text-lg',
                    participant.isSpeaking
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-white/10 text-slate-300',
                  )}
                >
                  {initials(participant.name)}
                </span>

                <p className="max-w-full truncate px-3 text-xs font-medium text-white sm:text-sm">
                  {isYou ? 'You' : participant.name}
                </p>

                {participant.isMuted ? (
                  <span
                    aria-label="Muted"
                    className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/80 text-slate-400"
                  >
                    <MicOff aria-hidden className="h-3.5 w-3.5" />
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </main>

      {/* Pinned, mute to the left of leave, as everyone expects. */}
      <footer className="shrink-0 border-t border-white/10 bg-slate-900 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        {/* Above the call controls, not among them: starting the class is an administrator's act on
            the session, not a control over their own microphone. Offered again after the class has
            ended, for the rest of its Thursday. */}
        {isSuperAdmin && (live !== 'ended' || canRestart) ? (
          <div className="mb-3 flex justify-center">
            <Button
              variant={live === 'live' ? 'outline' : 'primary'}
              size="sm"
              isLoading={isTogglingLive}
              onClick={() => {
                setTogglingLive(true);
                const action =
                  live === 'live'
                    ? repository.endPrepSession(access.session.id)
                    : repository.startPrepSession(access.session.id);

                void action
                  .then(() => {
                    notify(
                      'success',
                      live === 'live'
                        ? 'Class ended'
                        : live === 'ended'
                          ? 'Class started again — everyone in the room can see'
                          : 'Class started — everyone waiting can see',
                    );
                    return load();
                  })
                  .catch((error: unknown) =>
                    notify(
                      'error',
                      saveFailureMessage(error, live === 'live' ? 'end the class' : 'start the class'),
                    ),
                  )
                  .finally(() => setTogglingLive(false));
              }}
            >
              {live === 'live'
                ? 'End the class'
                : live === 'ended'
                  ? 'Start the class again'
                  : 'Start the class'}
            </Button>
          </div>
        ) : null}

        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            aria-label={room.isMuted ? 'Unmute your microphone' : 'Mute your microphone'}
            aria-pressed={room.isMuted}
            onClick={room.toggleMute}
            className={cn(
              'flex h-14 w-14 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
              room.isMuted
                ? 'bg-white/10 text-white hover:bg-white/20'
                : 'bg-white text-slate-900 hover:bg-slate-200',
            )}
          >
            {room.isMuted ? (
              <MicOff aria-hidden className="h-5 w-5" />
            ) : (
              <Mic aria-hidden className="h-5 w-5" />
            )}
          </button>

          <button
            type="button"
            aria-label="Leave the room"
            onClick={() => setLeaveConfirmOpen(true)}
            className="flex h-14 w-20 items-center justify-center rounded-full bg-danger text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <PhoneOff aria-hidden className="h-5 w-5" />
          </button>
        </div>
      </footer>

      <Modal
        isOpen={isLeaveConfirmOpen}
        onClose={() => setLeaveConfirmOpen(false)}
        title="Leave the prep class?"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setLeaveConfirmOpen(false)}>
              Stay
            </Button>
            <Button
              variant="dangerSolid"
              size="sm"
              onClick={() => {
                setLeaveConfirmOpen(false);
                room.leave();
              }}
            >
              Leave
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          You have been online {minutes} {minutes === 1 ? 'minute' : 'minutes'}. Your attendance is
          recorded from the room itself.
        </p>
      </Modal>
    </div>
  );
}
