WITH raw AS (
 SELECT string_to_array(line, '|') AS fields
 FROM regexp_split_to_table($crm$
imp0|Ismail Kajee|447930809141|salehakajee@hotmail.com|customer
imp1|Malik|447721541575|highlifew105te@gmail.com|customer
imp2|YOUR LOCAL HUB FOOD AND WINE|||customer
imp3|Anondo Bazar|||customer
imp4|Malik|447721541575|letsgofoodandwine@gmail.com|customer
imp5|Smokes - Texas BBQ Smokehouse|447422401234|smokestexas@gmail.com|customer
imp6|111a Burnt Oak Broadway|||customer
imp7|Coastbond|||customer
imp8|Adnan Ebrahim|447818555520|adnanebrahim46@gmail.com|customer
imp9|Hilton|||customer
imp10|Howitts|||customer
imp11|12 High St|||customer
imp12|Riddings|||customer
imp13|Vanisha Convenience|||customer
imp14|Sultan Barber|||customer
imp15|Vape shop|||customer
imp16|Mr Jaf Ha|447404257565|hardajaf@icloud.com|customer
imp17|Aisha Alhassan||batamia77@yahoo.com|customer
imp18|Bhavesh|447949822708|marishadarji@gmail.com|customer
imp19|Humera Fatima|447848390039|pondhairandcosmetic@outlook.com|customer
imp20|Muhammad Azim|447368451602|muhammadazim786@icloud.com|customer
imp21|DELICATE LAUNDRY LAB LTD|447823877628||customer
imp22|Shanthan Kumar Tholla|447823877628|hydalpharestaurant@gmail.com|customer
imp23|Zubayer Ahmed|447724802416|felthamflavours@gmail.com|customer
imp24|Hussain Ahmed|447826544172|t4.sevensisters@t4.co.uk|customer
imp25|ANGUS DONER AND RIBS LTD|447375482279|alai.1988@yahoo.com|customer
imp28|CELLENTRIC LTD|447440729948|business@webuyanymobile.com|customer
imp29|Mr Sabri Salih Salman|447778687274||customer
imp30|CRUSTS AND CRUMBS LTD|447733084455|mohdsohail628@gmail.com|customer
imp31|Zabhi Hussaini|447377066676|manager@jazari.co.uk|customer
imp32|Sidra||sidra@esperano.com|customer
imp33|Deep||preyadeep@gmail.com|pending
imp34|Shoukat (surname not given)|447448524465|shoukat_i@ymail.com|pending
imp35|Mas Bazar Queen's Market|||pending
imp36|P & S Phone Shop|||pending
imp38|Sumiya Rahman|447301601172|sumiyarahman7070@gmail.com|pending
imp41|Muhammad Ashraf||aansfabricstailorsltd@gmail.com|pending
imp42|Mahinder Singh||mahinderjeetsingh079@gmail.com|pending
imp43|MUHAMMAD ABUBAKAR MOURIGE||zaiqagalli@gmail.com|pending
imp44|SAYYED ANEESH Kunjathur Mohammad|447387008938|sakunjathurmohammad@gmail.com|pending
imp45|Heel Patel|||pending
imp48|Dr Gobind Grover|447828426444|ggrover90@hotmail.com|pending
imp49|Imran Khan (director)|447828881123|selektchicken296@gmail.com|pending
imp50|El Senorio Criollo Ltd|447445081018|elsenoriocriollo43@gmail.com|pending
imp51|Mr Fahim Besmell (director)||knockbox29@yahoo.com|pending
imp52|Jayalakshmi Kailasam|447952631579|bkailasam11@gmail.com|pending
imp53|Sathish Krishnan|447391119046|newjerseychicken26@gmail.com|pending
imp54|Hounslow Pizza & Chicken Ltd|447403375774||pending
imp55|Amanda Anderson|447427099805|amandamackin@rocketmail.com|pending
imp56|Dr Harpreet Singh|447312839005|technotangles1@gmail.com|pending
imp57|Imran Khan|447727547847|imran.khan1234@icloud.com|onboarding_lapsed
imp60|Mrs Lipi (new owner)|447577778753|pizzerialinden@gmail.com|onboarding_lapsed
imp65|Manjit Singh|447931416618||onboarding_lapsed
imp66|Aspire Recruitment & Training Ltd||abdallajaamac@gmail.com|onboarding_lapsed
imp67|Ali Zrar Hamad|447310439472|alizrar91@gmail.com|onboarding_lapsed
imp68|Margaret Ann Moore (Maggie)|447957096367|margaretmoore1856@yahoo.com|onboarding_lapsed
imp69|Sir Roy John Hunt|447379680467|smithdaryl089@gmail.com|pending
imp70|Paul Nicholson|447958996087|paulnicholson149@gmail.com|pending
imp71|Steve Burton|447770778321|steve_burton@live.co.uk|pending
imp72|Sheldon Crimes|447814211671|sheldonc0209@gmail.com|pending
imp73|Lewis Jackaman|447799648296|lewisjackaman@gmail.com|pending
imp74|Jozef Bacik|447963565272|jozefbacik67@gmail.com|pending
imp75|Jordon|447803536605|garrickjordon@gmail.com|pending
imp76|Valerie Spence|447763441568|valeriespence46@gmail.com|pending
imp77|Reuben|447484363702|reubenjamesmurray@gmail.com|pending
imp78|Maureen Yates|447855409486|maureenyates88@gmail.com|pending
imp79|Lima Basher||lima.basher@yahoo.com|pending
imp80|Haribay Limited|||pending
em1|The Olympus Projects||train@theolympusprojects.com|pending
em2|Andrei Panait||andreipma@gmail.com|pending
em3|Steven Kelly||steven@manchestersurfacing.com|pending
em4|Barry Todd||barrytodd@coxmotorgroup.com|pending
em5|Barry's Norway||norway@barrysnorway.com|pending
em6|Robert Gruben||robert@gopremiermodular.com|pending
$crm$, E'\n') AS line
), inserted AS (
 INSERT INTO public.support_contacts (source,source_ref,name,phone,email,status,whatsapp_number_id,receive_everything,created_by)
 SELECT 'manual','crm:' || fields[1],fields[2],nullif(public.support_phone_key(fields[3]),''),nullif(public.support_email_key(fields[4]),''),fields[5],NULL,false,NULL
 FROM raw WHERE cardinality(fields)=5
 ON CONFLICT (source,source_ref) DO NOTHING
 RETURNING id
)
INSERT INTO public.support_audit (actor_id,action,contact_id,detail)
SELECT NULL,'contact_added',id,'{"source":"manual","import":"crm_pipeline"}'::jsonb
FROM inserted;