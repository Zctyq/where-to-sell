import { handleZhihuSearch } from "../../../../lib/live/zhihu-search";
import { protectedApi } from "../../../../lib/access-routes";

export async function POST(request: Request) {
  return protectedApi(request, process.env, handleZhihuSearch);
}
