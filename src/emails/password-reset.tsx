import { Heading, Link, Text } from 'react-email';
import { EmailLayout, emailStyles } from './layout';

export interface PasswordResetEmailProps {
  firstName: string;
  resetUrl: string;
}

export const PASSWORD_RESET_SUBJECT = 'Réinitialisation de votre mot de passe';

export function PasswordResetEmail(props: PasswordResetEmailProps) {
  return (
    <EmailLayout preview={PASSWORD_RESET_SUBJECT}>
      <Heading as="h1" style={emailStyles.heading}>
        Réinitialisation de votre mot de passe
      </Heading>
      <Text style={emailStyles.paragraph}>
        {props.firstName.trim() ? `Bonjour ${props.firstName.trim()},` : 'Bonjour,'}
      </Text>
      <Text style={emailStyles.paragraph}>
        Vous avez demandé à réinitialiser le mot de passe de votre compte PARFUM DU CIEL. Ce lien
        est valable 1 heure :
      </Text>
      <Text style={emailStyles.paragraph}>
        <Link href={props.resetUrl} style={emailStyles.link}>
          Choisir un nouveau mot de passe
        </Link>
      </Text>
      <Text style={emailStyles.paragraph}>
        Si vous n’êtes pas à l’origine de cette demande, vous pouvez ignorer cet email : votre mot
        de passe actuel reste inchangé.
      </Text>
    </EmailLayout>
  );
}
