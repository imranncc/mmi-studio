import DemoLogin from './demo/page';
import {demoLearner} from './demo-auth';
import Studio from '@/components/Studio';
export const dynamic='force-dynamic';
export default async function Home(){
 const user=await demoLearner();
 if(user)return <Studio displayName={user.fullName}/>;
 return <DemoLogin/>;
}
