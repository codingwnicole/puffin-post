import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'

it('preserves reliable latest replies when upgrading existing activity data', () => {
  const db = new DatabaseSync(':memory:')
  try {
    const directory = 'src/db/migrations'
    const migration = '0045_reply_branch_blog_activity.sql'
    for (const file of readdirSync(directory).sort().filter(name => name.endsWith('.sql') && name < migration)) {
      db.exec(readFileSync(`${directory}/${file}`, 'utf8'))
    }
    db.exec(`
      INSERT INTO users (id,email,display_name,auth_identity) VALUES ('u','u@example.test','Writer','u');
      INSERT INTO workspaces (id,name,owner_user_id) VALUES ('w','Workspace','u');
      INSERT INTO characters (id,workspace_id,name) VALUES ('c','w','Character');
      INSERT INTO tumblr_connections (id,workspace_id,token_encrypted,token_secret_encrypted)
        VALUES ('tc','w','fixture','fixture');
      INSERT INTO character_blogs (id,workspace_id,character_id,tumblr_connection_id,blog_identifier,display_label)
        VALUES ('cb','w','c','tc','writer.tumblr.com','Writer');
      INSERT INTO partners (id,workspace_id,blog_identifier,display_label) VALUES ('p','w','partner.tumblr.com','Partner');
      INSERT INTO starters (id,workspace_id,character_id,title,source,root_post_id,root_blog_id)
        VALUES ('s','w','c','Scene','tumblr','100','partner.tumblr.com'), ('m','w','c','Manual','tumblr','manual','manual');
      INSERT INTO reply_branches (id,workspace_id,starter_id,partner_id,latest_post_id,last_poster,last_activity_at) VALUES
        ('own','w','s','p','101','Writer.tumblr.com','2026-11-25T12:00:00Z'),
        ('partner','w','s','p','102','partner.tumblr.com','2026-11-26T12:00:00Z'),
        ('undated','w','s','p','103','writer.tumblr.com','1970-01-01T00:00:00Z'),
        ('manual','w','m',NULL,'104','writer.tumblr.com','2026-11-26T12:00:00Z'),
        ('unassigned','w','s','p','105','other-muse.tumblr.com','2026-11-27T12:00:00Z');
    `)
    db.exec(readFileSync(`${directory}/${migration}`, 'utf8'))
    const activity = db.prepare('SELECT reply_branch_id AS branch, blog_identifier AS blog, posted_at AS at FROM reply_branch_blog_activity')
    expect(activity.all()).toEqual([{ branch: 'own', blog: 'writer.tumblr.com', at: '2026-11-25T12:00:00.000Z' }])
    db.exec("DELETE FROM reply_branches WHERE id='own'")
    expect(activity.all()).toEqual([])
  } finally {
    db.close()
  }
})
