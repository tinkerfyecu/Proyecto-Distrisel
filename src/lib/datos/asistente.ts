import "server-only";
import { db } from "../db";

/** Conversaciones del asistente virtual. */

export interface ChatSummary {
  id: number;
  public_id: string;
  user_name: string | null;
  escalated: number;
  ticket_code: string | null;
  messages: number;
  created_at: string;
  first_question: string | null;
}

export interface ChatMessageRow {
  id: number;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export function getChatConversation(id: number): ChatSummary | null {
  return (
    (db
      .prepare(
        `SELECT c.id, c.public_id, u.name AS user_name, c.escalated,
                t.code AS ticket_code, c.created_at,
                (SELECT COUNT(*) FROM chat_messages m WHERE m.conversation_id = c.id) AS messages,
                (SELECT m.content FROM chat_messages m
                  WHERE m.conversation_id = c.id AND m.role = 'user'
                  ORDER BY m.id LIMIT 1) AS first_question
           FROM chat_conversations c
           LEFT JOIN users u   ON u.id = c.user_id
           LEFT JOIN tickets t ON t.id = c.ticket_id
          WHERE c.id = ?`,
      )
      .get(id) as ChatSummary | undefined) ?? null
  );
}

export function listChatMessages(conversationId: number): ChatMessageRow[] {
  return db
    .prepare(
      `SELECT id, role, content, created_at
         FROM chat_messages
        WHERE conversation_id = ?
        ORDER BY id`,
    )
    .all(conversationId) as ChatMessageRow[];
}

export function listChatConversations(limit = 30): ChatSummary[] {
  return db
    .prepare(
      `SELECT c.id, c.public_id, u.name AS user_name, c.escalated,
              t.code AS ticket_code, c.created_at,
              (SELECT COUNT(*) FROM chat_messages m WHERE m.conversation_id = c.id) AS messages,
              (SELECT m.content FROM chat_messages m
                WHERE m.conversation_id = c.id AND m.role = 'user'
                ORDER BY m.id LIMIT 1) AS first_question
         FROM chat_conversations c
         LEFT JOIN users u   ON u.id = c.user_id
         LEFT JOIN tickets t ON t.id = c.ticket_id
        ORDER BY c.created_at DESC
        LIMIT ?`,
    )
    .all(limit) as ChatSummary[];
}
