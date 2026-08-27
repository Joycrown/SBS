'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ConnectionState,
  RemoteAudioTrack,
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrackPublication,
} from 'livekit-client';
import type { Uuid } from '@/lib/data/types';

export type RoomPhase = 'prejoin' | 'connecting' | 'joined' | 'left';
export type MicPermission = 'unknown' | 'granted' | 'denied';

export interface RoomParticipant {
  id: string;
  name: string;
  isSpeaking: boolean;
  isMuted: boolean;
}

export interface AudioRoom {
  phase: RoomPhase;
  connection: ConnectionState;
  participants: RoomParticipant[];
  isMuted: boolean;
  micPermission: MicPermission;
  /** Seconds connected, accumulated across reconnections rather than reset by them. */
  seconds: number;
  error: string | null;
  join: () => void;
  leave: () => void;
  toggleMute: () => void;
}

/**
 * Owns the connection to one prep room.
 *
 * The token is fetched from the server, which decides eligibility — the browser is never asked
 * whether the worker may join. Attendance is not measured here either: the on-screen timer is for
 * the worker's own reassurance, while the record comes from LiveKit's webhooks, so a manipulated
 * clock or a closed tab cannot change what is credited.
 */
export function useAudioRoom(prepSessionId: Uuid | null): AudioRoom {
  const roomRef = useRef<Room | null>(null);
  const [phase, setPhase] = useState<RoomPhase>('prejoin');
  const [connection, setConnection] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [isMuted, setMuted] = useState(true);
  const [micPermission, setMicPermission] = useState<MicPermission>('unknown');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const sync = useCallback((room: Room) => {
    const local = room.localParticipant;

    setParticipants([
      {
        id: local.identity,
        name: 'You',
        isSpeaking: local.isSpeaking,
        isMuted: !local.isMicrophoneEnabled,
      },
      ...[...room.remoteParticipants.values()].map((participant) => ({
        id: participant.identity,
        name: participant.name ?? participant.identity,
        isSpeaking: participant.isSpeaking,
        isMuted: participant.getTrackPublication(Track.Source.Microphone)?.isMuted ?? true,
      })),
    ]);
    setMuted(!local.isMicrophoneEnabled);
  }, []);

  const join = useCallback(() => {
    if (prepSessionId === null || roomRef.current !== null) return;

    setPhase('connecting');
    setError(null);

    void (async () => {
      try {
        const response = await fetch('/api/livekit/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prepSessionId }),
        });

        const body = (await response.json().catch(() => null)) as {
          token?: string;
          url?: string;
          error?: string;
        } | null;

        if (!response.ok || body?.token === undefined || body.url === undefined) {
          setError(body?.error ?? 'Could not open the audio room.');
          setPhase('prejoin');
          return;
        }

        const room = new Room({ adaptiveStream: true, dynacast: true });
        roomRef.current = room;

        room
          .on(RoomEvent.ConnectionStateChanged, (state) => setConnection(state))
          .on(RoomEvent.ParticipantConnected, () => sync(room))
          .on(RoomEvent.ParticipantDisconnected, () => sync(room))
          .on(RoomEvent.ActiveSpeakersChanged, () => sync(room))
          .on(RoomEvent.TrackMuted, () => sync(room))
          .on(RoomEvent.TrackUnmuted, () => sync(room))
          .on(RoomEvent.LocalTrackPublished, () => sync(room))
          .on(RoomEvent.Disconnected, () => setPhase('left'))
          .on(
            RoomEvent.TrackSubscribed,
            (track: Track, _publication: RemoteTrackPublication, _participant: RemoteParticipant) => {
              // Audio has to be attached to the document to be audible.
              if (track instanceof RemoteAudioTrack) {
                const element = track.attach();
                element.style.display = 'none';
                document.body.appendChild(element);
              }
            },
          );

        await room.connect(body.url, body.token);

        // Joining muted is deliberate: a room of 40 unmuted phones is unusable.
        try {
          await room.localParticipant.setMicrophoneEnabled(false);
          setMicPermission('granted');
        } catch {
          // Listening without a microphone is still worth joining for.
          setMicPermission('denied');
        }

        sync(room);
        setPhase('joined');
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'Could not join the audio room.');
        setPhase('prejoin');
        roomRef.current = null;
      }
    })();
  }, [prepSessionId, sync]);

  const leave = useCallback(() => {
    const room = roomRef.current;
    roomRef.current = null;

    if (room === null) {
      setPhase('left');
      return;
    }

    void room.disconnect().finally(() => setPhase('left'));
  }, []);

  const toggleMute = useCallback(() => {
    const room = roomRef.current;
    if (room === null) return;

    const next = !room.localParticipant.isMicrophoneEnabled;
    void room.localParticipant
      .setMicrophoneEnabled(next)
      .then(() => {
        setMicPermission('granted');
        sync(room);
      })
      .catch(() => setMicPermission('denied'));
  }, [sync]);

  // The timer runs while connected and does not reset on a reconnection, matching how the webhook
  // accumulates presence across drops.
  useEffect(() => {
    if (phase !== 'joined') return;

    const handle = setInterval(() => setSeconds((current) => current + 1), 1000);
    return () => clearInterval(handle);
  }, [phase]);

  // Leaving the page must disconnect, or the room keeps the participant and bills for them.
  useEffect(
    () => () => {
      void roomRef.current?.disconnect();
      roomRef.current = null;
    },
    [],
  );

  return {
    phase,
    connection,
    participants,
    isMuted,
    micPermission,
    seconds,
    error,
    join,
    leave,
    toggleMute,
  };
}
