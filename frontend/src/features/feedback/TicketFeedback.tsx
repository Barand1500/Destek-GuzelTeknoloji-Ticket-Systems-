import axios from 'axios';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../services/api';
import { TicketRatingScreen, type TicketRatingAnswer, type TicketRatingContext, type TicketRatingState } from './TicketRatingScreen';

// Public feedback must never participate in authenticated session refresh.
const guest = axios.create({ baseURL: '/api/v1', withCredentials: false });
type Feedback = { state: TicketRatingState; context?: TicketRatingContext; answer?: { rating: number; comment: string | null } };
function readFeedback(value: unknown): Feedback {
  if (!value || typeof value !== 'object') return { state: 'unavailable' };
  const data = value as Record<string, unknown>;
  if (!['ready', 'submitted', 'expired', 'reopened', 'unavailable'].includes(String(data.state))) return { state: 'unavailable' };
  const context = data.context as Record<string, unknown> | undefined;
  const validContext = context && ['ticketNumber', 'subject', 'staffName', 'expiresAt'].every(key => typeof context[key] === 'string');
  if (data.state === 'ready' && !validContext) return { state: 'unavailable' };
  const answer = data.answer as Record<string, unknown> | undefined;
  const validAnswer = answer && Number.isInteger(answer.rating) && Number(answer.rating) >= 1 && Number(answer.rating) <= 5 && (answer.comment === null || typeof answer.comment === 'string');
  return { state: data.state as TicketRatingState, ...(validContext ? { context: context as TicketRatingContext } : {}), ...(validAnswer ? { answer: answer as Feedback['answer'] } : {}) };
}

function FeedbackForm({ conversationId, token }: { conversationId?: string; token?: string }) {
  const [data, setData] = useState<Feedback>({ state: 'loading' });
  const client = conversationId ? api : guest;
  const path = conversationId ? `/feedback/conversations/${encodeURIComponent(conversationId)}` : `/public/feedback/${encodeURIComponent(token ?? '')}`;
  const currentPath = useRef(path);
  const requestId = useRef(0);
  currentPath.current = path;
  async function reload() {
    if (currentPath.current !== path) return;
    const request = ++requestId.current;
    try {
      const response = await client.get(path);
      if (request === requestId.current && currentPath.current === path) setData(response.data?.success === true ? readFeedback(response.data.data) : { state: 'unavailable' });
    } catch {
      if (request === requestId.current && currentPath.current === path) setData({ state: 'error' });
    }
  }
  useEffect(() => { setData({ state: 'loading' }); void reload(); return () => { requestId.current++; }; }, [path]);
  async function submit(answer: TicketRatingAnswer) {
    try {
      await client.post(path, answer);
      await reload();
    } catch (error) {
      if (axios.isAxiosError(error) && [409, 410].includes(error.response?.status ?? 0)) {
        await reload();
        throw new Error('Feedback state changed');
      }
      throw new Error('Feedback unavailable');
    }
  }
  return <TicketRatingScreen key={path} {...data} inline={Boolean(conversationId)} onSubmit={submit} onRetry={() => void reload()} />;
}

export function PublicTicketFeedback() {
  const { token } = useParams();
  useEffect(() => { document.documentElement.dataset.theme = localStorage.getItem('helpdesk-theme') === 'dark' ? 'dark' : 'light'; }, []);
  return <FeedbackForm token={token} />;
}

export function CustomerTicketFeedback({ conversationId }: { conversationId: string }) {
  return <FeedbackForm conversationId={conversationId} />;
}
