import { handleZhihuSearch } from "../../../../lib/live/zhihu-search";

export async function POST(request: Request) {
  return handleZhihuSearch(request);
}
