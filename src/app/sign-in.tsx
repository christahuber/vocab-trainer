import { goBack, Screen } from '../ui/kit';
import { SignInForm } from '../ui/sign-in-form';

export default function SignInAgain() {
  return <Screen title="Sign in"><SignInForm onDone={() => goBack()} /></Screen>;
}
