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
  eventName?: string;
  eventDate?: string;
  eventLocation?: string;
  eventAttendees?: string;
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
  const [eventName, setEventName] = React.useState('');
  const [eventDate, setEventDate] = React.useState('');
  const [eventLocation, setEventLocation] = React.useState('');
  const [eventAttendees, setEventAttendees] = React.useState('');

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
        ...(subject === 'invitation'
          ? { eventName, eventDate, eventLocation, eventAttendees }
          : {}),
      });

      if (result.ok) {
        setConfirmation(result.data);
        setName('');
        setEmail('');
        setOrderReference('');
        setMessage('');
        setEventName('');
        setEventDate('');
        setEventLocation('');
        setEventAttendees('');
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
            onChange={(event) => {
              setSubject(event.target.value as ContactSubject);
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.eventName;
                delete next.eventDate;
                delete next.eventLocation;
                delete next.eventAttendees;
                return next;
              });
            }}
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

      {subject === 'invitation' ? (
        <fieldset
          data-contact-invitation="true"
          className="space-y-5 rounded-[10px] border border-[#E4E2DD] bg-[#FFFFFF] p-4 sm:p-5"
        >
          <legend className="px-1 text-sm font-semibold text-[#18181B]">
            Fiche d&apos;invitation
          </legend>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="contact-event-name"
                className="mb-1.5 block text-sm font-semibold text-[#18181B]"
              >
                Nom de l’événement <span aria-hidden="true">*</span>
              </label>
              <Input
                id="contact-event-name"
                name="eventName"
                type="text"
                required
                value={eventName}
                onChange={(event) => setEventName(event.target.value)}
                aria-invalid={Boolean(fieldErrors.eventName)}
                aria-describedby={fieldErrors.eventName ? 'contact-event-name-error' : undefined}
                placeholder="Ex. Conférence de femmes"
                className="scroll-mb-24"
              />
              {fieldErrors.eventName ? (
                <p
                  id="contact-event-name-error"
                  aria-live="polite"
                  className="mt-1.5 text-xs font-semibold text-[#B91C1C]"
                >
                  {fieldErrors.eventName}
                </p>
              ) : null}
            </div>
            <div>
              <label
                htmlFor="contact-event-date"
                className="mb-1.5 block text-sm font-semibold text-[#18181B]"
              >
                Date souhaitée <span aria-hidden="true">*</span>
              </label>
              <Input
                id="contact-event-date"
                name="eventDate"
                type="date"
                required
                value={eventDate}
                onChange={(event) => setEventDate(event.target.value)}
                aria-invalid={Boolean(fieldErrors.eventDate)}
                aria-describedby={fieldErrors.eventDate ? 'contact-event-date-error' : undefined}
                className="scroll-mb-24"
              />
              {fieldErrors.eventDate ? (
                <p
                  id="contact-event-date-error"
                  aria-live="polite"
                  className="mt-1.5 text-xs font-semibold text-[#B91C1C]"
                >
                  {fieldErrors.eventDate}
                </p>
              ) : null}
            </div>
            <div>
              <label
                htmlFor="contact-event-location"
                className="mb-1.5 block text-sm font-semibold text-[#18181B]"
              >
                Lieu <span aria-hidden="true">*</span>
              </label>
              <Input
                id="contact-event-location"
                name="eventLocation"
                type="text"
                required
                value={eventLocation}
                onChange={(event) => setEventLocation(event.target.value)}
                aria-invalid={Boolean(fieldErrors.eventLocation)}
                aria-describedby={fieldErrors.eventLocation ? 'contact-event-location-error' : undefined}
                placeholder="Ville, pays"
                className="scroll-mb-24"
              />
              {fieldErrors.eventLocation ? (
                <p
                  id="contact-event-location-error"
                  aria-live="polite"
                  className="mt-1.5 text-xs font-semibold text-[#B91C1C]"
                >
                  {fieldErrors.eventLocation}
                </p>
              ) : null}
            </div>
            <div>
              <label
                htmlFor="contact-event-attendees"
                className="mb-1.5 block text-sm font-semibold text-[#18181B]"
              >
                Nombre approximatif de participants (facultatif)
              </label>
              <Input
                id="contact-event-attendees"
                name="eventAttendees"
                type="number"
                min={1}
                inputMode="numeric"
                value={eventAttendees}
                onChange={(event) => setEventAttendees(event.target.value)}
                aria-invalid={Boolean(fieldErrors.eventAttendees)}
                aria-describedby={fieldErrors.eventAttendees ? 'contact-event-attendees-error' : undefined}
                placeholder="Ex. 150"
                className="scroll-mb-24"
              />
              {fieldErrors.eventAttendees ? (
                <p
                  id="contact-event-attendees-error"
                  aria-live="polite"
                  className="mt-1.5 text-xs font-semibold text-[#B91C1C]"
                >
                  {fieldErrors.eventAttendees}
                </p>
              ) : null}
            </div>
          </div>
        </fieldset>
      ) : null}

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
          placeholder={
            subject === 'invitation'
              ? 'Présentez votre événement et votre invitation…'
              : subject === 'priere'
                ? 'Confiez-nous votre sujet de prière…'
                : 'Précisez votre demande…'
          }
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
