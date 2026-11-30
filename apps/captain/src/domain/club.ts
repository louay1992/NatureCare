export type ClubRewardTask={claim_id:string;request_no:number;revision:number;stage:"pending"|"preparing"|"with_captain"|"fulfilled"|"rejected";reward_name:string;recipient_name:string;phone:string;address:string;updated_at:string};
export const clubStages={pending:"قيد المراجعة",preparing:"قيد التجهيز",with_captain:"جاهزة للتسليم",fulfilled:"تم الاستلام",rejected:"ألغي الطلب"};
