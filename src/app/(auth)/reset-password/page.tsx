import { ResetPasswordScreen } from './ResetPasswordScreen';

export const metadata = { title: 'Reset password' };

/**
 * One route for both halves of the reset.
 *
 * Which half to show is decided in the browser, not here: a recovery link comes back with its
 * tokens in the URL fragment, and a fragment is never sent to the server.
 */
export default function ResetPasswordPage() {
  return <ResetPasswordScreen />;
}
