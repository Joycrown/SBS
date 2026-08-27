import { PrepRoomScreen } from './PrepRoomScreen';

export const metadata = { title: 'Prep room' };

/**
 * Deliberately outside `AppShell`.
 *
 * A call takes the whole screen: a sidebar beside it invites navigating away mid-session, and the
 * header duplicated what the room already says. Leaving is the way out, and the room provides it.
 */
export default function PrepRoomPage() {
  return <PrepRoomScreen />;
}
