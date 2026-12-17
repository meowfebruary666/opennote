import {sqliteTable,text,integer} from 'drizzle-orm/sqlite-core';
export const profiles=sqliteTable('profiles',{
 uid:text('uid').primaryKey(),name:text('name').notNull().unique(),library:text('library').notNull(),
 avatar:integer('avatar').notNull(),display:text('display').notNull().default(''),
 spotify:text('spotify'),apple:text('apple'),noteText:text('note_text').notNull().default(''),
 sharing:integer('sharing').notNull().default(0),updates:integer('updates').notNull().default(0),email:text('email'),
 genres:text('genres').notNull().default(''),
 role:text('role').notNull().default('member'),
 badges:text('badges').notNull().default('[]'),
 revision:integer('revision').notNull().default(0),
 inviteWindow:integer('invite_window').notNull().default(0),
 inviteCount:integer('invite_count').notNull().default(0)
});
export const friends=sqliteTable('friends',{
 pair:text('pair').primaryKey(),
 sender:text('sender').notNull().references(()=>profiles.uid,{onDelete:'cascade'}),
 recipient:text('recipient').notNull().references(()=>profiles.uid,{onDelete:'cascade'}),
 created:integer('created').notNull(),accepted:integer('accepted').notNull().default(0)
});
export const verification=sqliteTable('verification',{
 uid:text('uid').primaryKey().references(()=>profiles.uid,{onDelete:'cascade'}),
 email:text('email').notNull(),
 digest:text('digest').notNull(),
 sent:integer('sent').notNull(),
 attempts:integer('attempts').notNull().default(0),
 verified:integer('verified').notNull().default(0)
});
