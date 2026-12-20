'use client';

import { useEffect, useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button, Card, CardHeader, Skeleton } from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { getRepository } from '@/lib/data/provider';
import type { Profile } from '@/lib/data/types';
import { formatPhone } from '@/lib/domain/credentials';
import { ChangePasswordCard } from './ChangePasswordCard';
import { EditNameModal, type EditNameTarget } from './EditNameModal';

/** Everyone's own account: who the app thinks they are, their name, and their password. */
export function AccountScreen() {
  const { session: appSession, isReady, rename } = useSession();
  const repository = useMemo(() => getRepository(), []);
  const [profile, setProfile] = useState<Profile | null>(null);

  /*
   * The phone and email come from the profile rather than the session.
   *
   * The session is loaded on every screen in the app and carries only what the shell needs; adding
   * two fields for the benefit of one page would put them in every payload. One extra read here,
   * on a page nobody opens twice in a sitting, is the cheaper trade.
   */
  const profileId = appSession?.profileId ?? null;

  useEffect(() => {
    if (profileId === null) return;
    let cancelled = false;

    void repository
      .getProfile(profileId)
      .then((row) => {
        if (!cancelled) setProfile(row);
      })
      .catch(() => {
        // Left null: the details card is skipped and changing a password still works, which is what
        // someone came here to do.
      });

    return () => {
      cancelled = true;
    };
  }, [profileId, repository]);

  const session = appSession;
  const [editing, setEditing] = useState<EditNameTarget | null>(null);

  if (!isReady || session === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader title={session.fullName} subtitle="Your details" />
        <dl className="divide-y divide-slate-100 border-t border-slate-100">
          {/* Theirs to correct, unlike the rest: nobody knows how their name is spelt better. */}
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <dt className="text-sm text-slate-500">Name</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-semibold text-slate-900">
                {session.fullName}
              </span>
              {profile === null ? null : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setEditing({
                      profileId: profile.id,
                      fullName: profile.fullName,
                      surname: profile.surname,
                    })
                  }
                >
                  <Pencil aria-hidden className="h-3.5 w-3.5" />
                  Edit
                </Button>
              )}
            </dd>
          </div>
          {/* Phone first: it is the thing they sign in with, so it is the thing worth confirming. */}
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <dt className="text-sm text-slate-500">Phone</dt>
            <dd className="text-sm font-semibold text-slate-900">
              {profile === null ? '—' : formatPhone(profile.phone)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <dt className="text-sm text-slate-500">Email</dt>
            <dd className="min-w-0 truncate text-sm text-slate-900">{profile?.email ?? '—'}</dd>
          </div>
          {session.className === null ? null : (
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <dt className="text-sm text-slate-500">Class</dt>
              <dd className="text-sm text-slate-900">{session.className}</dd>
            </div>
          )}
        </dl>
        <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
          Ask the Sunday Bible School administrator to correct your phone, email or class.
        </p>
      </Card>

      <ChangePasswordCard phone={profile === null ? 'your phone number' : formatPhone(profile.phone)} />

      <EditNameModal
        target={editing}
        isSelf
        onClose={() => setEditing(null)}
        onSaved={(saved) => {
          setProfile(saved);
          // The header and sidebar read the session, so they change with it.
          rename(saved.fullName);
        }}
      />
    </div>
  );
}
