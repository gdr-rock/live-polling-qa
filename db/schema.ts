import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// Store the definitions, participants, responses and presentation state separately.
export const questions = sqliteTable("questions", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull().default("main"),
  prompt: text("prompt").notNull(),
  type: text("type").notNull(),
  options: text("options").notNull().default("[]"),
  mediaType: text("media_type").notNull().default(""),
  mediaUrl: text("media_url").notNull().default(""),
  mediaAlt: text("media_alt").notNull().default(""),
  ratingMin: integer("rating_min").notNull().default(1),
  ratingMax: integer("rating_max").notNull().default(5),
  sortOrder: integer("sort_order").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("questions_room_order_idx").on(table.roomId, table.sortOrder)]);

export const participants = sqliteTable("participants", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull().default("main"),
  name: text("name"),
  joinedAt: integer("joined_at").notNull(),
  lastSeen: integer("last_seen").notNull(),
  joinedExplicit: integer("joined_explicit").notNull().default(0),
}, (table) => [index("participants_room_joined_idx").on(table.roomId, table.joinedExplicit)]);

export const answers = sqliteTable("answers", {
  id: text("id").primaryKey(),
  questionId: text("question_id").notNull(),
  participantId: text("participant_id").notNull(),
  value: text("value").notNull(),
  hidden: integer("hidden").notNull().default(0),
  createdAt: integer("created_at").notNull(),
}, (table) => [uniqueIndex("answers_question_participant_unique").on(table.questionId, table.participantId), index("answers_question_idx").on(table.questionId)]);

// A rating answer is unique per question, item and participant.
export const ratingAnswers = sqliteTable("rating_answers", {
  id: text("id").primaryKey(),
  questionId: text("question_id").notNull(),
  itemIndex: integer("item_index").notNull(),
  participantId: text("participant_id").notNull(),
  value: integer("value").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  uniqueIndex("rating_answers_question_item_participant_unique").on(table.questionId, table.itemIndex, table.participantId),
  index("rating_answers_question_item_idx").on(table.questionId, table.itemIndex),
]);

export const reactions = sqliteTable("reactions", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull().default("main"),
  participantId: text("participant_id").notNull(),
  emoji: text("emoji").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("reactions_created_idx").on(table.createdAt), index("reactions_room_created_idx").on(table.roomId, table.createdAt)]);

// Each workspace has its own question sequence and lifecycle state.
export const rooms = sqliteTable("rooms", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  phase: text("phase").notNull().default("start"),
  closed: integer("closed").notNull().default(0),
  activeQuestionId: text("active_question_id"),
  accepting: integer("accepting").notNull().default(0),
  showResults: integer("show_results").notNull().default(1),
  ratingItemIndex: integer("rating_item_index").notNull().default(0),
  ratingSort: text("rating_sort").notNull().default("original"),
  ratingRound: text("rating_round").notNull().default("half"),
  createdAt: integer("created_at").notNull(),
});

export const roomSettings = sqliteTable("room_settings", {
  id: integer("id").primaryKey(),
  activeQuestionId: text("active_question_id"),
  accepting: integer("accepting").notNull().default(0),
  showResults: integer("show_results").notNull().default(1),
});
