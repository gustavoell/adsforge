-- chaves naturais para o upsert da sincronização com a Meta
alter table businesses add constraint businesses_conn_fb_key unique (connection_id, fb_business_id);
alter table pages add constraint pages_conn_fb_key unique (connection_id, fb_page_id);
alter table pixels add constraint pixels_acc_fb_key unique (ad_account_id, fb_pixel_id);
