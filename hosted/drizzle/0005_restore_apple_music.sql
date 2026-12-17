ALTER TABLE `profiles` ADD `apple` text;
--> statement-breakpoint
UPDATE profiles SET apple = CASE
 WHEN json_type(spotify,'$.appleId')='integer' THEN spotify
 ELSE CASE json_extract(spotify,'$.spotifyId')
  WHEN '4Na0siMtWOW9pJoWJ1Ponv' THEN json_object('appleId',1097861833,'noteStart',0)
  WHEN '6MXXY2eiWkpDCezVCc0cMH' THEN json_object('appleId',1442846038,'noteStart',0)
  WHEN '52ojopYMUzeNcudsoz7O9D' THEN json_object('appleId',1440838708,'noteStart',0)
  WHEN '5Qv2Nby1xTr9pQyjkrc94J' THEN json_object('appleId',1109715293,'noteStart',0)
 END
END WHERE json_valid(spotify);
