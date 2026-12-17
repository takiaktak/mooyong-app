/* หมูหยองแอป: ค่าจาก Supabase (ปุ่ม Connect). ว่างไว้ = โหมดทดลอง
   ทั้งสองค่านี้เปิดเผยได้ ความปลอดภัยคุมด้วย Row Level Security ใน supabase/schema.sql
   ห้ามใส่ service_role / secret key ในไฟล์นี้ */
window.MOO_CONFIG = {
  supabaseUrl: 'https://fmrstqfcrbygtmimmsaj.supabase.co',
  supabaseAnonKey: 'sb_publishable_BjXDe5E-iwuBrq6iT0rWYA_Tyt5B-mt',
  // ปุ่มเข้าด้วยบัญชีอื่นที่เปิดใช้แล้วใน Supabase (Authentication → Sign In / Providers) ที่ยังไม่อยู่ในรายการจะขึ้นว่า "เร็ว ๆ นี้"
  providers: ['google', 'line']
};
