import {sqliteTable,text,integer,index} from 'drizzle-orm/sqlite-core';
export const users=sqliteTable('users',{
 id:integer('id').primaryKey({autoIncrement:true}),
 token:text('token').notNull().unique(),
 name:text('name').notNull().unique(),
 display:text('display').notNull().default(''),
 bio:text('bio').notNull().default(''),
 note:text('note').notNull().default(''),
 song:integer('song'),
 country:text('country'),
 start:integer('start').notNull().default(0)
});
export const friends=sqliteTable('friends',{
 pair:text('pair').primaryKey(),
 sender:integer('sender').notNull().references(()=>users.id,{onDelete:'cascade'}),
 recipient:integer('recipient').notNull().references(()=>users.id,{onDelete:'cascade'}),
 accepted:integer('accepted').notNull().default(0)
},t=>[index('sent').on(t.sender),index('received').on(t.recipient)]);
export const limits=sqliteTable('limits',{
 key:text('key').primaryKey(),
 hits:integer('hits').notNull(),
 expires:integer('expires').notNull()
},t=>[index('expiry').on(t.expires)]);
