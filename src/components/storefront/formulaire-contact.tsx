'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ActionResult } from '@/lib/action-result';
import {
  CONTACT_SUBJECTS,
  CONTACT_SUBJECT_LABELS,
  type ContactSubject,
} from '@/lib/contact-subjects';
import type { ContactSubmissionResult } from '@/modules/editorial';

export type SubmitContactAction = (input: {
  name: string;
  email: string;
  subject: ContactSubject;
  orderReference: string;
  message: string;
}) => Promise<ActionResult<ContactSubmissionResult>>;

export function FormulaireContact({
  initialSubject,
  submitAction,
}: {
  initialSubject: ContactSubject;
  submitAction: SubmitContactAction;
}) {
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [subject, setSubject] = React.useState<ContactSubject>(initialSubject);
  const [orderReference, setOrderReference] = React.useState('');
  const [message, setMessage] = React.useState('');

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);
  const errorAlertRef = React.useRef<HTMLDivElement | null>(null);
  const confirmationHeadingRef = React.useRef<HTMLHeadingElement | null>(null);

  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [confirmation, setConfirmation] = React.useState<ContactSubmissionResult | null>(null);

  const focusLater = (targetRef: React.RefObject<HTMLElement | null>) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => targetRef.current?.focus());
    } else {
      targetRef.current?.focus();
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current) {
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);
    setFieldErrors({});

    try {
      const result = await submitAction({
        name,
        email,
        subject,
        orderReference,
        message,
      });

      if (result.ok) {
        setConfirmation(result.data);
        setName('');
        setEmail('');
        setOrderReference('');
        setMessage('');
        focusLater(confirmationHeadingRef);
      } else {
        setErrorMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        focusLater(errorAlertRef);
      }
    } catch {
      setErrorMessage(
        'Une erreur réseau est survenue. Vos saisies sont conservées, vous pouvez réessayer.',
      );
      focusLater(errorAlertRef);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <section
        role="status"
        aria-live="polite"
        data-contact-confirmation="true"
        className="rounded-[12px] border border-[#EBD5DA] bg-[#FBF0F2] p-6 text-[#18181B] sm:p-8"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-[#6B3541]"
            strokeWidth={1.8}
          />
          <div className="space-y-2">
            <h2
              ref={confirmationHeadingRef}
              tabIndex={-1}
              className="focus-ring-light rounded-[4px] font-serif text-xl font-semibold text-[#18181B]"
            >
              Votre message a bien été transmis
            </h2>
            <p className="text-[0.9375rem] leading-relaxed text-[#52525B]">
              Objet enregistré : <strong className="font-semibold text-[#18181B]">{confirmation.subjectLabel}</strong>. Notre équipe vous répondra sous 48 heures ouvrées.
            </p>
            <p className="text-xs text-[#52525B] tabular-nums">
              Référence de suivi : {confirmation.requestId}
            </p>
            <div className="flex flex-wrap gap-3 pt-3">
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={() => setConfirmation(null)}
              >
                Envoyer un autre message
              </Button>
              <Button asChild className="rounded-full">
                <Link href="/">Retour à l&apos;accueil</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-5 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-5 sm:p-8"
    >
      <p className="text-xs text-[#52525B]">
        <span aria-hidden="true">*</span> Champs obligatoires
      </p>

      {errorMessage ? (
        <div
          ref={errorAlertRef}
          tabIndex={-1}
          role="alert"
          aria-live="assertive"
          data-contact-error="true"
          className="rounded-[10px] border border-[#B91C1C] bg-[#B91C1C] px-4 py-3 text-sm font-semibold text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#18181B] focus:ring-offset-2"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="contact-name"
            className="mb-1.5 block text-sm font-semibold text-[#18181B]"
          >
            Nom complet <span aria-hidden="true">*</span>
          </label>
          <Input
            id="contact-name"
            name="name"
            type="text"
            required
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? 'contact-name-error' : undefined}
            placeholder="Claire Dupont"
            className="scroll-mb-24"
          />
          {fieldErrors.name ? (
            <p id="contact-name-error" className="mt-1.5 text-xs font-semibold text-[#B91C1C]">
              {fieldErrors.name}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="contact-email"
            className="mb-1.5 block text-sm font-semibold text-[#18181B]"
          >
            Adresse e-mail <span aria-hidden="true">*</span>
          </label>
          <Input
            id="contact-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? 'contact-email-error' : undefined}
            placeholder="claire@exemple.fr"
            className="scroll-mb-24"
          />
          {fieldErrors.email ? (
            <p id="contact-email-error" className="mt-1.5 text-xs font-semibold text-[#B91C1C]">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="contact-subject"
            className="mb-1.5 block text-sm font-semibold text-[#18181B]"
          >
            Objet de votre demande <span aria-hidden="true">*</span>
          </label>
          <select
            id="contact-subject"
            name="subject"
            required
            value={subject}
            onChange={(event) => setSubject(event.target.value as ContactSubject)}
            aria-invalid={Boolean(fieldErrors.subject)}
            aria-describedby={fieldErrors.subject ? 'contact-subject-error' : undefined}
            className="focus-ring-light flex min-h-[44px] w-full scroll-mb-24 rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-sm text-[#18181B] aria-[invalid=true]:border-[#B91C1C]"
          >
            {CONTACT_SUBJECTS.map((optionKey) => (
              <option key={optionKey} value={optionKey}>
                {CONTACT_SUBJECT_LABELS[optionKey]}
              </option>
            ))}
          </select>
          {fieldErrors.subject ? (
            <p id="contact-subject-error" className="mt-1.5 text-xs font-semibold text-[#B91C1C]">
              {fieldErrors.subject}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="contact-order-ref"
            className="mb-1.5 block text-sm font-semibold text-[#18181B]"
          >
            Référence commande (facultatif)
          </label>
          <Input
            id="contact-order-ref"
            name="orderReference"
            type="text"
            value={orderReference}
            onChange={(event) => setOrderReference(event.target.value)}
            aria-invalid={Boolean(fieldErrors.orderReference)}
            aria-describedby={fieldErrors.orderReference ? 'contact-order-ref-error' : undefined}
            placeholder="Ex. PDC-2027-0012"
            className="scroll-mb-24"
          />
          {fieldErrors.orderReference ? (
            <p id="contact-order-ref-error" className="mt-1.5 text-xs font-semibold text-[#B91C1C]">
              {fieldErrors.orderReference}
            </p>
          ) : null}
        </div>
      </div>

      <div>
        <label
          htmlFor="contact-message"
          className="mb-1.5 block text-sm font-semibold text-[#18181B]"
        >
          Votre message <span aria-hidden="true">*</span>
        </label>
        <textarea
          id="contact-message"
          name="message"
          required
          rows={5}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          aria-invalid={Boolean(fieldErrors.message)}
          aria-describedby={fieldErrors.message ? 'contact-message-error' : undefined}
          placeholder="Précisez votre demande (question commande, retrait à Toulouse, ou demande RGPD)…"
          className="focus-ring-light flex min-h-[132px] w-full scroll-mb-24 rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2.5 text-sm text-[#18181B] placeholder:text-[#52525B] aria-[invalid=true]:border-[#B91C1C]"
        />
        {fieldErrors.message ? (
          <p id="contact-message-error" className="mt-1.5 text-xs font-semibold text-[#B91C1C]">
            {fieldErrors.message}
          </p>
        ) : null}
      </div>

      <p className="text-xs leading-relaxed text-[#52525B]">
        Vos informations sont utilisées uniquement pour répondre à votre demande. Pour en savoir plus, consultez nos{' '}
        <Link
          href="/mentions-legales"
          className="focus-ring-light font-semibold text-[#18181B] underline underline-offset-4"
        >
          mentions légales &amp; confidentialité
        </Link>
        .
      </p>

      <div className="pt-1">
        <Button
          type="submit"
          variant="card"
          disabled={isSubmitting}
          aria-disabled={isSubmitting}
          className="w-full scroll-mb-24 sm:w-auto"
        >
          {isSubmitting ? 'Envoi en cours…' : 'Envoyer mon message'}
        </Button>
      </div>
    </form>
  );
}
