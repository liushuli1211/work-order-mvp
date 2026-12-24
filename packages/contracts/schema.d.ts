export interface paths {
    "/overview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 总览及统一筛选
         * @description ADMIN 访问，区县仅用于统计和筛选。环节和时间同时筛选时须命中同一来源行。按 work_order_id 去重，统计期间限定增量指标，事件过滤才缩小对应明细。日期范围左闭右开，业务时区待确认。
         */
        get: operations["overview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/districts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 区域进度
         * @description ADMIN 访问，区县仅用于统计和筛选。环节和时间同时筛选时须命中同一来源行。按 work_order_id 去重，统计期间限定增量指标，事件过滤才缩小对应明细。日期范围左闭右开，业务时区待确认。 区县近似名称不合并。
         */
        get: operations["districts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employees": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 员工目录与进度
         * @description ADMIN 访问，区县仅用于统计和筛选。环节和时间同时筛选时须命中同一来源行。按 work_order_id 去重，统计期间限定增量指标，事件过滤才缩小对应明细。日期范围左闭右开，业务时区待确认。 以当前责任关系汇总，按员工工号或姓名搜索。
         */
        get: operations["employees"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/work-orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 工单明细列表
         * @description ADMIN 访问，区县仅用于统计和筛选。环节和时间同时筛选时须命中同一来源行。按 work_order_id 去重，统计期间限定增量指标，事件过滤才缩小对应明细。日期范围左闭右开，业务时区待确认。
         */
        get: operations["listOrders"];
        put?: never;
        /**
         * 人工补录
         * @description ADMIN 须提供最终责任人工号和姓名。原始编号未知留空，不从任意业务字段拼接。
         */
        post: operations["createManualOrder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/work-orders/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 工单详情
         * @description 当前工单摘要和最终责任人。逐行内容另查环节明细。
         */
        get: operations["getOrder"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/work-orders/{id}/changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 字段差异历史
         * @description 逐字段前后值及多行来源，按版本倒序。
         */
        get: operations["orderChanges"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/work-orders/{id}/assignments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 责任关系历史
         * @description 按分配记录时间倒序，保留历次工号和姓名快照。
         */
        get: operations["orderAssignments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/work-orders/{id}/stages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 逐行查看工单环节记录
         * @description 按批次和来源位置稳定分页。总数为来源记录数，同流水号、多环节和内容相同行均可出现。
         */
        get: operations["listOrderStages"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/imports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询历史批次
         * @description ADMIN。按批次创建时间过滤。
         */
        get: operations["listImports"];
        put?: never;
        /**
         * 登记文件并生成预览
         * @description ADMIN。按授权数据集与文件 SHA-256 去重。预览只写暂存及审计。禁止将工作簿传至公网模型。
         */
        post: operations["uploadImport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/imports/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询批次与回执
         * @description ADMIN。请求中断时先查批次结果。
         */
        get: operations["getImport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/imports/{id}/rows": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 分类预览与异常定位
         * @description ADMIN。返回预览版本下的分页差异及错误。
         */
        get: operations["listImportRows"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/imports/{id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 重做原批次预览
         * @description ADMIN。仅允许未提交且无活动处理的可恢复批次。新版本需重新确认。
         */
        post: operations["previewAgain"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/imports/{id}/commit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 按已确认的版本提交
         * @description ADMIN。READY 且无阻断错误才可写入。核对 ADMIN、规则、来源顺序和目标版本。按事务写入工单、逐行环节、唯一当前责任、变更历史和回执。相同已提交预览重放原回执。
         */
        post: operations["commitBatch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/notifications/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 预览逐单接收人和正文
         * @description ADMIN 逐单核对当前责任。预览不发送。真实模式须有有效且核准的身份映射。
         */
        post: operations["previewReminder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/notifications/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 确认指定版本的预览
         * @description 仅 ADMIN。模式、映射、责任、正文、权限或版本改变须重做预览。目标存在阻断时不提交。先记通知意图再由适配器处理。
         */
        post: operations["confirmReminder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * P1 催办历史及组结果
         * @description ADMIN 按确认时间及工单查询历史快照，员工无登录入口。
         */
        get: operations["notificationHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/notifications/{id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * P1 重试一条明确失败的记录
         * @description 服务端复核原接收人、模式、映射、内容、ADMIN 和当前工单。UNKNOWN 须先对账。若已重试返回已有关联结果或冲突，禁止并发重复。
         */
        post: operations["retryReminder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 读取 ADMIN 配置摘要
         * @description 仅 ADMIN。区县是统计字段，员工没有登录账号。
         */
        get: operations["settings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/field-registry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 查询字段登记版本及扩展列
         * @description ADMIN 查看。导入时登记新列，旧版仍可追溯。不在本轮提前定义未核准的映射写入策略。
         */
        get: operations["listFields"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employees/{id}/ding-identity": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * 授权后维护员工钉钉身份
         * @description 仅 ADMIN。按员工 ID 建立独立企业映射，变更不改分配，旧催办预览失效。
         */
        put: operations["mapIdentity"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/queries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * P1 自然语言统计
         * @description 只读。后端校验 ADMIN 并计算，AI 仅解析及表达。无证据或不支持的问题拒答。禁止发送原始 Excel 到公网模型。
         */
        post: operations["runReadOnlyQuery"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 管理员登录 */
        post: operations["authLogin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取当前登录身份 */
        get: operations["authMe"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 撤销当前会话 */
        post: operations["authLogout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employee-mappings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 员工 ID 映射和全员汇总，含未映射员工 */
        get: operations["listMappings"];
        put?: never;
        /** 按受理工号新增映射，不创建登录账号 */
        post: operations["addMapping"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employee-mappings/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 终止指定映射版本并保留历史 */
        delete: operations["deleteMapping"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employee-mappings/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 按员工内部 ID 查看历次映射 */
        get: operations["mappingHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employee-mappings/template": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 下载五列空白样表 */
        get: operations["mappingTemplate"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employee-mappings/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 导出筛选范围的全部员工 */
        get: operations["exportMappings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employee-mappings/import/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 本机校验 Excel，最多 5 MiB、5000 行，有效期 10 分钟 */
        post: operations["previewMappings"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employee-mappings/import/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 按预览原子提交，不覆盖工单责任关系 */
        post: operations["confirmMappings"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employee-mappings/sync/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 按姓名核对通讯录，仅返回本机员工及工单涉及的人员，不写入 */
        post: operations["previewDirectorySync"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/employee-mappings/sync/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 只补齐预览中匹配唯一且无冲突的空缺，忽略例外并保留原映射 */
        post: operations["confirmDirectorySync"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/bulk-orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询大宗订单或原始行及筛选范围内汇总 */
        get: operations["listBulkRecords"];
        put?: never;
        /** 补录一条大宗工单记录，不按业务字段合并 */
        post: operations["createBulkRecord"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/bulk-orders/{id}/nodes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 按记录 ID 查询同订单全部节点，当前节点在首位，其余按批次和原始开始时间排列 */
        get: operations["getBulkNodes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/bulk-orders/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 按大宗记录内部 ID 查询原始详情 */
        get: operations["getBulkRecord"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/bulk-reminders/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 预览大宗催办对象和去重订单，10 分钟有效 */
        post: operations["previewBulkReminder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/bulk-reminders/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 按人合并并记录本机模拟结果 */
        post: operations["confirmBulkReminder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/bulk-reminders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询大宗模拟催办消息 */
        get: operations["bulkReminderHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/reminder-cards/{category}/{id}/mock-receive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 模拟收件人点击收到，仅停止这条合并通知的本机模拟提醒 */
        post: operations["mockReceiveReminder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/reminder-cards/{category}/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查看单一收件人的模拟催办图片数据和订单清单 */
        get: operations["reminderCard"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/reminder-cards/{category}/{id}/file": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 下载该收件人确认时的催办清单，不含联系方式 */
        get: operations["downloadReminderSheet"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/order-files/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 最近 100 个已提交工单批次 */
        get: operations["orderFileHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/order-files/{category}/template": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 下载当前分类 Excel 空白样表 */
        get: operations["orderTemplate"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/order-files/{category}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 本地校验并按编号和工号预览，10 分钟有效 */
        post: operations["previewOrderFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/order-files/{category}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 确认写入同类文件，原始行保留，整批提交 */
        post: operations["confirmOrderFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/order-files/{category}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 导出筛选结果的所有原始环节行，含原始联系方式 */
        post: operations["exportOrderFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/assistant/analyze": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 首页匿名分析、带上下文的业务问答及操作规划。分析本身不发送通知。 */
        post: operations["analyzeOrders"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/assistant/connection": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 读取本次登录的模型设置状态，不返回密钥或调用模型 */
        get: operations["getAssistantConnection"];
        put?: never;
        /** 设置或清除本次会话或本机的模型密钥，仅本机演示服务可用 */
        post: operations["setAssistantConnection"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** @description 提示不含密钥、原始业务行或员工身份详情。 */
        Problem: {
            code: string;
            message: string;
            request_id: string;
            field?: string;
            batch_id?: string;
            retryable?: boolean;
        };
        /** @description 原始层保留 20 项可空字段。用于工单摘要时多值无法确定的字段留空，在 ambiguous_fields 中列出。完整行值见来源与环节。 */
        OriginalFields: {
            /**
             * 流水号
             * @description 候选工单标识，可对应多条环节。
             */
            serial_no: string | null;
            /**
             * 订单号
             * @description 独立保存，可多行同号，见 Q02。
             */
            order_no: string | null;
            /**
             * 业务类型说明
             * @description 按原值展示、筛选。
             */
            business_type: string | null;
            /**
             * 订单
             * @description 保留原值，与订单号分列。
             */
            order_raw: string | null;
            /**
             * 电信类型说明
             * @description 不合并到业务类型。
             */
            telecom_type: string | null;
            /**
             * 费用信息
             * @description 单位待定，不换算或合计。
             */
            fee_raw: string | null;
            /**
             * 状态
             * @description 原码。Y、B、T、X 为已知样例。
             */
            status_code: string | null;
            /**
             * 订单状态说明
             * @description 与状态码并存，禁止自动翻译。
             */
            status_text: string | null;
            /**
             * 受理时间
             * @description 逐行保留原值、格式与解析值。
             */
            accepted_at: string | null;
            /**
             * 年份
             * @description 保留 YYYYMM，校验有效月份。
             */
            period_ym: string | null;
            /**
             * 工单创建时间
             * @description 逐行原值与平台写入时间分开。
             */
            created_at_source: string | null;
            /**
             * 受理工号
             * @description 最终责任人工号，保留前导零。
             */
            handler_no: string | null;
            /**
             * 受理工号姓名
             * @description 最终责任人姓名，同名按工号区分。
             */
            handler_name: string | null;
            /**
             * 区县
             * @description 仅作统计筛选，相近名称分列。
             */
            district: string | null;
            /**
             * 工单类型
             * @description 独立筛选，保留源值。
             */
            work_order_type: string | null;
            /**
             * 环节名称
             * @description 逐行保存，不据此判重或推时。
             */
            stage_name: string | null;
            /**
             * 受理渠道编码
             * @description 保留编码精度和前导零。
             */
            channel_code: string | null;
            /**
             * 受理渠道名称
             * @description 原名，独立于渠道编码。
             */
            channel_name: string | null;
            /**
             * 受理渠道部门
             * @description 可筛选，不推导组织隶属。
             */
            channel_dept: string | null;
            /**
             * 受理渠道网格
             * @description 独立于“受理渠道网络”。
             */
            channel_grid: string | null;
        };
        /** @description 手工创建也需唯一最终责任人。服务端生成内部 ID，禁止传入系统流水号、来源或账号。 */
        ManualCreate: {
            fields: {
                /**
                 * 订单号
                 * @description 独立保存，可多行同号，见 Q02。
                 */
                order_no?: string | null;
                /**
                 * 业务类型说明
                 * @description 按原值展示、筛选。
                 */
                business_type?: string | null;
                /**
                 * 订单
                 * @description 保留原值，与订单号分列。
                 */
                order_raw?: string | null;
                /**
                 * 电信类型说明
                 * @description 不合并到业务类型。
                 */
                telecom_type?: string | null;
                /**
                 * 费用信息
                 * @description 单位待定，不换算或合计。
                 */
                fee_raw?: string | null;
                /**
                 * 状态
                 * @description 原码。Y、B、T、X 为已知样例。
                 */
                status_code?: string | null;
                /**
                 * 订单状态说明
                 * @description 与状态码并存，禁止自动翻译。
                 */
                status_text?: string | null;
                /**
                 * 受理时间
                 * @description 逐行保留原值、格式与解析值。
                 */
                accepted_at?: string | null;
                /**
                 * 年份
                 * @description 保留 YYYYMM，校验有效月份。
                 */
                period_ym?: string | null;
                /**
                 * 工单创建时间
                 * @description 逐行原值与平台写入时间分开。
                 */
                created_at_source?: string | null;
                /** @description 完整受理工号，即最终责任人工号。 */
                handler_no: string;
                /** @description 受理工号姓名，即最终责任人姓名。 */
                handler_name: string;
                /**
                 * 区县
                 * @description 仅作统计筛选，相近名称分列。
                 */
                district?: string | null;
                /**
                 * 工单类型
                 * @description 独立筛选，保留源值。
                 */
                work_order_type?: string | null;
                /**
                 * 环节名称
                 * @description 逐行保存，不据此判重或推时。
                 */
                stage_name?: string | null;
                /**
                 * 受理渠道编码
                 * @description 保留编码精度和前导零。
                 */
                channel_code?: string | null;
                /**
                 * 受理渠道名称
                 * @description 原名，独立于渠道编码。
                 */
                channel_name?: string | null;
                /**
                 * 受理渠道部门
                 * @description 可筛选，不推导组织隶属。
                 */
                channel_dept?: string | null;
                /**
                 * 受理渠道网格
                 * @description 独立于“受理渠道网络”。
                 */
                channel_grid?: string | null;
            };
            note?: string;
        };
        /** @description 每单恰好一人。按受理工号和受理工号姓名保存当前分配快照。导入时若未提供姓名，按完整工号匹配已有员工或同一文件中的唯一姓名，保留来源行原值。不依赖钉钉映射。 */
        Owner: {
            employee_id: string;
            owner_no: string;
            owner_name: string;
            assignment_id: string;
            assigned_at: string | null;
            /** Format: date-time */
            recorded_at: string;
        };
        /** @description 工单摘要。batch_id 取最近写入工单的批次，stage_record_count 为累计来源记录数。不能按最后一行生成当前环节。 */
        WorkOrder: {
            work_order_id: string;
            version: number;
            fields: components["schemas"]["OriginalFields"];
            /** @enum {string} */
            origin: "EXCEL" | "MANUAL";
            owner: components["schemas"]["Owner"];
            tracking_state: string | null;
            /** Format: date-time */
            first_seen_at: string;
            last_imported_at: string | null;
            last_changed_at: string | null;
            batch_id: string | null;
            stage_record_count: number;
            ambiguous_fields: ("serial_no" | "order_no" | "business_type" | "order_raw" | "telecom_type" | "fee_raw" | "status_code" | "status_text" | "accepted_at" | "period_ym" | "created_at_source" | "handler_no" | "handler_name" | "district" | "work_order_type" | "stage_name" | "channel_code" | "channel_name" | "channel_dept" | "channel_grid")[];
            /** @description 人工补录备注 */
            manual_note?: string | null;
            /** @description 该订单已有的催办记录数 */
            reminder_count?: number;
            /** @description 当前最终责任人名下的全部公众工单数，跨页且不受列表筛选影响。 */
            owner_order_count?: number;
            /** @description 该公众订单下全部非空流水号，按最近导入优先去重。流水号筛选匹配任一来源行。 */
            serial_numbers?: string[];
            /** @description 本机合成工单 */
            synthetic?: boolean;
            /** @description 最近导入的非空环节记录。同一批次按来源行号倒序。导入时间只表示系统记录时间，原始环节名称及多值标记不变。 */
            latest_stage?: {
                stage_record_id: string;
                stage_name: string;
                /** Format: date-time */
                imported_at: string;
            } | null;
            /** @constant */
            category?: "SINGLE";
            /** @description 本机虚拟工单共用的测试接收账号掩码，仅模拟。 */
            test_recipient?: string;
        };
        WorkOrderPage: {
            items: components["schemas"]["WorkOrder"][];
            total: number;
            page: number;
            page_size: number;
            snapshot: string;
            last_imported_at: string | null;
        };
        /** @description 责任快照。工号变化时终止旧分配并新增，单张正式工单恰有一条当前分配。 */
        Assignment: {
            assignment_id: string;
            work_order_id: string;
            employee_id: string;
            owner_no: string;
            owner_name: string;
            assigned_at: string | null;
            /** Format: date-time */
            recorded_at: string;
            ended_at: string | null;
            is_current: boolean;
            /** @enum {string} */
            basis: "EXCEL" | "MANUAL";
            operator_id: string;
            batch_id: string | null;
            row_ids: string[];
        } & ({
            /** @constant */
            is_current?: true;
            ended_at?: null;
        } | {
            /** @constant */
            is_current?: false;
            /** Format: date-time */
            ended_at?: string;
        });
        /** @description 工单或责任差异保留前后值和来源行。环节只有核实同一业务环节后才可比较，单纯多一条来源不合成变化。 */
        Change: {
            change_id: string;
            work_order_id: string;
            version: number;
            /** @enum {string} */
            object_type: "ORDER" | "ASSIGNMENT" | "STAGE";
            stage_record_id: string | null;
            field: string;
            before: string | null;
            after: string | null;
            /** Format: date-time */
            observed_at: string;
            operator_id: string;
            /** @enum {string} */
            source: "EXCEL" | "MANUAL";
            batch_id: string | null;
            row_ids: string[];
        };
        /** @description 文件内来源，不作为环节业务键。 */
        SourceLocation: {
            batch_id: string;
            row_id: string;
            sheet: string;
            row_number: number;
        };
        /** @description 补充字段及任何新增列以数组按位置保留。缺列不会删除已登记字段。 */
        ExtensionValue: {
            header: string;
            column_number: number;
            logical_name: string | null;
            raw_value: string | null;
            format: string | null;
            /** @enum {string} */
            state: "PENDING" | "ACTIVE";
        };
        /** @description 逐行保存时间原值、格式和可验证的解析值。含义未定时不假设是环节到达时间。 */
        SourceTime: {
            header: string;
            column_number: number;
            raw_value: string | null;
            format: string | null;
            parsed_at: string | null;
            /** @enum {string} */
            meaning: "ACCEPTED_AT" | "CREATED_AT_SOURCE" | "UNCONFIRMED" | "OTHER_CONFIRMED";
        };
        /** @description 内部记录 ID 仅定位这一条观测，不代表业务环节唯一标识。名称、原码、受理及创建时间均在行级 fields。无环节业务唯一约束，相同内容按来源行全部保留。 */
        StageRecord: {
            stage_record_id: string;
            work_order_id: string;
            source: components["schemas"]["SourceLocation"];
            fields: components["schemas"]["OriginalFields"];
            present_fields: ("serial_no" | "order_no" | "business_type" | "order_raw" | "telecom_type" | "fee_raw" | "status_code" | "status_text" | "accepted_at" | "period_ym" | "created_at_source" | "handler_no" | "handler_name" | "district" | "work_order_type" | "stage_name" | "channel_code" | "channel_name" | "channel_dept" | "channel_grid")[];
            source_times: components["schemas"]["SourceTime"][];
            extensions: components["schemas"]["ExtensionValue"][];
            /** Format: date-time */
            imported_at: string;
        };
        /** @description 服务端核对 ADMIN，所有筛选条件取交集，区县为空时不限定区域。 */
        OrderFilters: {
            /** @description 原始流水号 */
            serial_no?: string;
            /** @description 原始订单号 */
            order_no?: string;
            /** @description 区县仅作筛选，不作授权 */
            district?: string;
            /** @description 当前最终责任人内部 ID */
            employee_id?: string;
            /** @description 状态原码，不预设字典映射 */
            status_code?: string;
            /** @description 原始订单状态说明 */
            status_text?: string;
            /** @description 业务类型说明 */
            business_type?: string;
            /** @description 工单类型 */
            work_order_type?: string;
            /** @description 环节原值 */
            stage_name?: string;
            /** @description 渠道部门 */
            channel_dept?: string;
            /** @description 渠道网格 */
            channel_grid?: string;
            /**
             * Format: date-time
             * @description 受理时间下界，含
             */
            accepted_from?: string;
            /**
             * Format: date-time
             * @description 受理时间上界，不含
             */
            accepted_until?: string;
            /**
             * Format: date-time
             * @description 源创建时间下界，含
             */
            created_from?: string;
            /**
             * Format: date-time
             * @description 源创建时间上界，不含
             */
            created_until?: string;
            /**
             * Format: date-time
             * @description 统计期间起点，含。与截止时间成对传递。
             */
            period_from?: string;
            /**
             * Format: date-time
             * @description 统计期间终点，不含。未传时建议使用已确认业务时区的当天。
             */
            period_until?: string;
            /**
             * @description 按统计期间内不同工单下钻，未传时保留全量匹配工单。
             * @enum {string}
             */
            event?: "NEW" | "CHANGED" | "STATUS_CHANGED";
            /**
             * @description 仅查对应字段缺失的工单。
             * @enum {string}
             */
            missing?: "district" | "status_code" | "stage_name" | "business_type";
        };
        /** @description 按原始值统计不同工单。空值单列。 */
        Bucket: {
            value: string | null;
            count: number;
        };
        /** @description 按环节名称统计来源行与不同工单数。各组涉及工单可重叠。 */
        StageBucket: {
            stage_name: string | null;
            order_count: number;
            record_count: number;
        };
        District: {
            district: string | null;
            employee_count: number;
            total: number;
            by_status: components["schemas"]["Bucket"][];
            by_stage: components["schemas"]["StageBucket"][];
            new_orders: number;
            changed_orders: number;
            status_changed_orders: number;
            /** @description 未指定截止时点时为 null。 */
            unchanged_orders: number | null;
        };
        Employee: {
            employee_id: string;
            employee_no: string;
            name: string;
            districts: string[];
            last_changed_at: string | null;
            total: number;
            by_status: components["schemas"]["Bucket"][];
            by_stage: components["schemas"]["StageBucket"][];
            new_orders: number;
            changed_orders: number;
            status_changed_orders: number;
            timing: components["schemas"]["EmployeeTiming"];
        };
        /** @description 未确认待处理规则时 pending_reminders 为空。未导入时 last_imported_at 为空，禁止显示为实时数据。 */
        Overview: {
            last_imported_at: string | null;
            snapshot: string;
            /** Format: date-time */
            period_from: string;
            /** Format: date-time */
            period_until: string;
            district_count: number;
            employee_count: number;
            total: number;
            by_status: components["schemas"]["Bucket"][];
            by_stage: components["schemas"]["StageBucket"][];
            new_orders: number;
            changed_orders: number;
            status_changed_orders: number;
            by_district: components["schemas"]["Bucket"][];
            by_employee_id: components["schemas"]["Bucket"][];
            by_business_type: components["schemas"]["Bucket"][];
            recent_changes: components["schemas"]["Change"][];
            pending_reminders: number | null;
            /** @description 当前库的合成工单数量 */
            synthetic_count?: number;
            /** @description 最近七个本机自然日的首次登记、变更工单数，分别按工单去重。 */
            daily_activity?: {
                day: string;
                created: number;
                changed: number;
            }[];
            /** @constant */
            category?: "SINGLE";
            /** @description 大宗原始记录数，不计入公众工单或状态汇总。 */
            bulk_record_count?: number;
            /** @description 大宗订单号去重后的订单数。 */
            bulk_order_count?: number;
        };
        DistrictPage: {
            items: components["schemas"]["District"][];
            total: number;
            page: number;
            page_size: number;
            snapshot: string;
            last_imported_at: string | null;
            summary: components["schemas"]["DistrictSummary"];
            /** Format: date-time */
            period_from: string;
            /** Format: date-time */
            period_until: string;
            channel_departments: string[];
            channel_grids: string[];
        };
        EmployeePage: {
            items: components["schemas"]["Employee"][];
            total: number;
            page: number;
            page_size: number;
            snapshot: string;
            last_imported_at: string | null;
            timing: components["schemas"]["EmployeeTiming"];
            follow_up: components["schemas"]["EmployeeFollowUp"];
            summary: {
                total: number;
                new_orders: number;
                changed_orders: number;
                status_changed_orders: number;
                synthetic_count: number;
            };
            /** Format: date-time */
            period_from: string;
            /** Format: date-time */
            period_until: string;
            available_districts: string[];
            available_statuses: string[];
        };
        ChangePage: {
            items: components["schemas"]["Change"][];
            total: number;
            page: number;
            page_size: number;
        };
        AssignmentPage: {
            items: components["schemas"]["Assignment"][];
            total: number;
            page: number;
            page_size: number;
        };
        /** @enum {string} */
        BatchState: "RECEIVED" | "PREVIEWING" | "READY" | "BLOCKED" | "STALE" | "COMMITTING" | "COMMITTED" | "FAILED";
        StagePage: {
            items: components["schemas"]["StageRecord"][];
            total: number;
            page: number;
            page_size: number;
            snapshot: string;
            last_imported_at: string | null;
        };
        /** @enum {string} */
        RowCategory: "STAGE_ROW" | "INVALID";
        /** @description total = stage_rows + invalid。possible_repeats 仅为相同内容后续行提示，不扣除且不作为唯一性证据。excluded 包含表头和整行空白。 */
        RowCounts: {
            total: number;
            stage_rows: number;
            invalid: number;
            possible_repeats: number;
            excluded: number;
        };
        /** @description 仅含可归属工单，每单一次。total = new + changed + unchanged。仅新增环节来源不算主字段变化。 */
        OrderCounts: {
            total: number;
            new: number;
            changed: number;
            unchanged: number;
        };
        /** @description 预览已写入环节数为 0。成功后为该批实际累计值。重传显示原回执的累计数，本次不追加。 */
        Counts: {
            rows: components["schemas"]["RowCounts"];
            orders: components["schemas"]["OrderCounts"];
            stage_records_written: number;
        };
        /** @description 返回可操作的脱敏提示。 */
        Issue: {
            code: string;
            message: string;
            field: string | null;
            /** @enum {string} */
            severity: "WARNING" | "ERROR";
        };
        /** @description READY 须有版本和计数。COMMITTED 必有提交时间、回执和计数。来源顺序只采用已批准依据。 */
        ImportBatch: {
            batch_id: string;
            batch_no: string;
            file_name: string;
            sha256: string;
            operator_id: string;
            status: components["schemas"]["BatchState"];
            /** Format: date-time */
            created_at: string;
            committed_at: string | null;
            rule_version: string;
            preview_version: string | null;
            counts: components["schemas"]["Counts"] | null;
            issues: components["schemas"]["Issue"][];
            receipt_id: string | null;
            source_sequence: string | null;
            corrects_batch_id: string | null;
        };
        FieldDiff: {
            field: string;
            before: string | null;
            after: string | null;
        };
        /** @description 每个来源位置一条。order_action 表示所在工单的预期动作，多行不可重复累加工单。异常时可空。possible_repeat 既不阻止入库也不删除记录。 */
        ImportRow: {
            source: components["schemas"]["SourceLocation"];
            fields: components["schemas"]["OriginalFields"];
            present_fields: ("serial_no" | "order_no" | "business_type" | "order_raw" | "telecom_type" | "fee_raw" | "status_code" | "status_text" | "accepted_at" | "period_ym" | "created_at_source" | "handler_no" | "handler_name" | "district" | "work_order_type" | "stage_name" | "channel_code" | "channel_name" | "channel_dept" | "channel_grid")[];
            source_times: components["schemas"]["SourceTime"][];
            extensions: components["schemas"]["ExtensionValue"][];
            classification: components["schemas"]["RowCategory"];
            order_action: ("NEW" | "CHANGED" | "UNCHANGED") | null;
            target_id: string | null;
            target_version: number | null;
            possible_repeat: boolean;
            stage_record_id: string | null;
            issues: components["schemas"]["Issue"][];
            diffs: components["schemas"]["FieldDiff"][];
        };
        Upload: {
            /**
             * Format: binary
             * @description Excel 原始字节。实际格式和上限由 Q12 核准。
             */
            file: string;
            corrects_batch_id?: string;
        };
        BatchPage: {
            items: components["schemas"]["ImportBatch"][];
            total: number;
            page: number;
            page_size: number;
        };
        ImportRowPage: {
            items: components["schemas"]["ImportRow"][];
            total: number;
            page: number;
            page_size: number;
        };
        Confirm: {
            preview_version: string;
            /** @constant */
            confirm: true;
        };
        /** @enum {string} */
        SendMode: "MOCK" | "REAL";
        /** @enum {string} */
        DeliveryState: "SIMULATED" | "SIMULATION_FAILED" | "QUEUED" | "ACCEPTED" | "DELIVERED" | "FAILED" | "UNKNOWN";
        ReminderTarget: {
            work_order_id: string;
            order_version: number;
            owner: components["schemas"]["Owner"];
            message: string;
            /** @constant */
            channel: "DINGTALK_PERSONAL";
            eligible: boolean;
            block_reason: string | null;
            duplicate_warning: boolean;
            /** @description 公众订单号 */
            order_no?: string | null;
            /** @description 本机虚拟工单共用的测试接收账号掩码，仅模拟。 */
            test_recipient?: string;
            line?: components["schemas"]["ReminderLine"];
        };
        /** @description P0 单张，P1 可多张。接收人和发送模式均由服务端决定。 */
        ReminderRequest: {
            work_order_ids: string[];
            message: string;
            /** @description 选择该员工全部公众工单时提供。只核对范围，接收人仍由当前责任关系和员工映射决定。 */
            all_for_employee_id?: string;
        };
        /** @description 展示内容、接收人、模式和不可发原因。授权未完成时仅返回 MOCK。 */
        ReminderPreview: {
            preview_id: string;
            preview_version: string;
            mode: components["schemas"]["SendMode"];
            /** Format: date-time */
            expires_at: string;
            targets: components["schemas"]["ReminderTarget"][];
        };
        /** @description 接收人和内容以本次确认快照为准。模拟无真实回执。真实通道受理与送达分开。 */
        Notification: {
            notification_id: string;
            group_id: string;
            work_order_id: string;
            assignment_id: string;
            recipient_no: string;
            recipient_name: string;
            mapping_version: number | null;
            /** @constant */
            channel: "DINGTALK_PERSONAL";
            message: string;
            operator_id: string;
            mode: components["schemas"]["SendMode"];
            status: components["schemas"]["DeliveryState"];
            /** Format: date-time */
            confirmed_at: string;
            attempted_at: string | null;
            receipt_id: string | null;
            error_code: string | null;
            retry_of: string | null;
            /** @description 同一条模拟消息涵盖的订单数 */
            merged_orders?: number;
            /** @description 消息视图中同一接收人的订单列表 */
            orders?: {
                work_order_id: string;
                order_no: string | null;
            }[];
            /** @description 公众订单号 */
            order_no?: string | null;
            /** @description 当前原始流水号 */
            serial_no?: string | null;
            /** @description 操作管理员账号 */
            operator_name?: string | null;
            feedback?: components["schemas"]["MockFeedback"];
        } & ({
            /** @constant */
            mode?: "MOCK";
            mapping_version?: null;
            /** @enum {string} */
            status?: "SIMULATED" | "SIMULATION_FAILED";
            receipt_id?: null;
        } | {
            /** @constant */
            mode?: "REAL";
            mapping_version?: number;
            /** @enum {string} */
            status?: "QUEUED" | "ACCEPTED" | "DELIVERED" | "FAILED" | "UNKNOWN";
        });
        /** @description 每单一条可追溯结果。HTTP 处理成功不等于消息已送达。 */
        NotificationGroup: {
            group_id: string;
            results: components["schemas"]["Notification"][];
            /** @description 本批按最终责任人合并的模拟消息数，results 逐订单留痕。 */
            message_count?: number;
        };
        ConfirmReminder: {
            preview_id: string;
            preview_version: string;
            /** @constant */
            confirm: true;
        };
        NotificationPage: {
            items: components["schemas"]["Notification"][];
            total: number;
            page: number;
            page_size: number;
        };
        Retry: {
            /** @constant */
            confirm: true;
            expected_assignment_id: string;
            expected_mode: components["schemas"]["SendMode"];
        };
        /** @description 只读摘要。无区域授权配置或凭据。 */
        Settings: {
            /** @constant */
            login_role: "ADMIN";
            rule_version: string;
            order_key_confirmed: boolean;
            stage_key_confirmed: boolean;
            ding_mode: components["schemas"]["SendMode"];
            app_authorized: boolean;
            robot_enabled: boolean;
            personal_message_allowed: boolean;
            bulk_rule_version?: string;
        };
        /** @description 按版本追加登记。保留 20 个原始字段、系统字段与智家信息 smart_home_raw、测量室 measurement_room_raw、受理渠道网络 channel_network_raw。受理渠道网格 channel_grid 独立。缺列不删除，未知表头允许追加为 PENDING。 */
        FieldDefinition: {
            version: string;
            header: string;
            logical_name: string;
            /** @enum {string} */
            layer: "ORIGINAL" | "SYSTEM" | "EXTENSION";
            /** @enum {string} */
            state: "PENDING" | "ACTIVE";
            data_type: string;
            /** @enum {string} */
            blank_policy: "KEEP" | "CLEAR" | "UNCONFIRMED";
            aliases: string[];
        };
        RegistryPage: {
            items: components["schemas"]["FieldDefinition"][];
            total: number;
            page: number;
            page_size: number;
            category: components["schemas"]["OrderCategory"];
        };
        /** @description 本机模拟，企业范围由服务端管理。编辑传当前版本，首次添加或已删除后重新绑定传 0。 */
        IdentityUpdate: {
            enterprise_id: string;
            ding_user_id: string;
            expected_version: number;
            /** @constant */
            confirm: true;
            district?: string;
            remark?: string;
        };
        /** @description 未核实映射不能用于真实发送。 */
        IdentityReceipt: {
            mapping_id: string;
            employee_id: string;
            enterprise_id: string;
            version: number;
            verified: boolean;
            /** Format: date-time */
            updated_at: string;
        };
        /** @description 只允许获准查询，不接收文件、任意 SQL、责任更新或发送意图。 */
        Query: {
            question: string;
            filters?: components["schemas"]["OrderFilters"];
        };
        /** @description 每项指标须能按相同条件下钻。 */
        Evidence: {
            label: string;
            value: number;
            filters: components["schemas"]["OrderFilters"];
            /** @constant */
            path: "/work-orders";
        };
        /** @description 数值只能来自 ADMIN 发起的受控查询。 */
        Answer: {
            answer: string;
            snapshot: string;
            last_imported_at: string | null;
            metrics: components["schemas"]["Evidence"][];
        };
        LoginRequest: {
            username: string;
            password: string;
        };
        AdminSession: {
            admin_id: string;
            username: string;
            /** @constant */
            role: "ADMIN";
            /** Format: date-time */
            expires_at: string;
        };
        LoginResult: {
            admin_id: string;
            username: string;
            /** @constant */
            role: "ADMIN";
            /** Format: date-time */
            expires_at: string;
            /** @constant */
            token_type: "Bearer";
            access_token: string;
        };
        DistrictSummary: {
            employee_count: number;
            total: number;
            by_status: components["schemas"]["Bucket"][];
            by_stage: components["schemas"]["StageBucket"][];
            new_orders: number;
            changed_orders: number;
            status_changed_orders: number;
            /** @description 未指定截止时点时为 null。 */
            unchanged_orders: number | null;
            district_count: number;
            synthetic_count: number;
        };
        EmployeeTiming: {
            messages: number;
            received: number;
            /** @description 毫秒，无有效样本时为空。 */
            avg_receipt_ms: number | null;
            /** @description 毫秒，无有效样本时为空。 */
            longest_pending_ms: number | null;
            orders: number;
            updated: number;
            /** @description 毫秒，无有效样本时为空。 */
            avg_update_ms: number | null;
            /** @description 毫秒，无有效样本时为空。 */
            longest_unchanged_ms: number | null;
            oldest_unchanged_order: string | null;
            /** Format: date-time */
            last_reminded_at: string | null;
        };
        EmployeeFollowUp: {
            /** Format: date-time */
            period_from: string;
            /** Format: date-time */
            period_until: string;
            min_samples: number;
            min_people: number;
            margin_percent: number;
            min_gap_ms: number;
            receipt_people: number;
            update_people: number;
            /** @description 毫秒，无有效样本时为空。 */
            receipt_median_ms: number | null;
            /** @description 毫秒，无有效样本时为空。 */
            update_median_ms: number | null;
            observed_people: number;
            slow_people: number;
            pending: number;
            unchanged: number;
            items: {
                employee_id: string;
                employee_no: string;
                name: string;
                timing: components["schemas"]["EmployeeTiming"];
                slower_receipt: boolean;
                slower_update: boolean;
                waiting: boolean;
            }[];
        };
        DirectorySource: {
            /** @enum {string} */
            source: "DINGTALK" | "DEMO";
        } | {
            /** @constant */
            source: "DINGTALK";
            app_key: string;
            /** @description 仅供本次读取，不写入本机数据库或预览缓存。 */
            app_secret: string;
        };
        DirectoryMatch: {
            name: string;
            employee_no: string;
            original: string;
            ding_user_id: string;
            department: string;
            source: string;
            /** @enum {string} */
            state: "ready" | "same" | "missing" | "conflict";
            reason: string;
        };
        DirectoryPreview: {
            preview_id: string | null;
            expires_at: string | null;
            items: components["schemas"]["DirectoryMatch"][];
            /** @enum {string} */
            source: "DINGTALK" | "FILE" | "DEMO";
            counts: {
                ready: number;
                same: number;
                missing: number;
                conflict: number;
            };
        };
        MappingCreate: {
            /** @description 与工单的受理工号或当前处理人工号逐字一致。前导零、大小写必须保留。 */
            employee_no: string;
            name: string;
            ding_user_id: string;
            district?: string;
            remark?: string;
            /** @constant */
            confirm: true;
        };
        MappingItem: {
            /** @description 与工单的受理工号或当前处理人工号逐字一致。前导零、大小写必须保留。 */
            employee_no: string;
            name: string;
            ding_user_id: string;
            district: string;
            remark: string;
            employee_id: string;
            enterprise_id: string;
            mapping_id: string | null;
            /** @enum {string} */
            state: "mapped" | "missing" | "conflict";
            version: number;
            updated_at: string | null;
            simulated: boolean;
            order_count: number;
            /** @description 本机虚拟工单共用的测试接收账号掩码，仅模拟。 */
            test_recipient?: string;
        };
        MappingPage: {
            directory_prompt: boolean;
            directory_enabled: boolean;
            demo_available: boolean;
            items: components["schemas"]["MappingItem"][];
            total: number;
            page: number;
            page_size: number;
            summary: {
                total: number;
                mapped: number;
                missing: number;
                conflict: number;
                simulated: number;
            };
        };
        MappingVersion: {
            version: number;
            ding_user_id: string;
            district: string;
            remark: string;
            started_at: string;
            ended_at: string | null;
            reason: string | null;
            operator: string;
            closed_by: string | null;
        };
        MappingHistory: {
            items: components["schemas"]["MappingVersion"][];
        };
        MappingDelete: {
            /** @constant */
            confirm: true;
        };
        MappingDeleted: {
            mapping_id: string;
            ended_at: string;
        };
        MappingImportRow: {
            employee_no: string;
            name: string;
            ding_user_id: string;
            district: string;
            remark: string;
            row: number;
            /** @enum {string} */
            action: "create" | "update" | "unchanged" | "invalid";
            issue: string;
            new_employee: boolean;
            previous_id: string | null;
        };
        MappingTotals: {
            create: number;
            update: number;
            unchanged: number;
            invalid: number;
            new_employees: number;
        };
        MappingPreview: {
            preview_id: string | null;
            expires_at: string | null;
            items: components["schemas"]["MappingImportRow"][];
            counts: components["schemas"]["MappingTotals"];
        };
        MappingConfirm: {
            preview_id: string;
            /** @constant */
            confirm: true;
        };
        /**
         * @description Excel 公众工单必填订单号与受理工号。订单号唯一，允许多个流水号，同批责任人冲突阻止导入。跨批次按订单号追加环节，保留责任变更历史。姓名缺失时按完整工号匹配已登记员工和本表中的唯一姓名，无法匹配或冲突时按原行号提示核对。大宗仅必填订单号，与当前处理人工号一起分组，缺当前处理人工号时单行成组，可另选受理工号或按唯一姓名匹配责任客户经理。其他列可省略或留空。大宗分组限于同一文件，两类均保留全部原始行。
         * @enum {string}
         */
        OrderCategory: "SINGLE" | "BULK";
        /** @description 原始字段保留文本。列表和补录回执中的电话已脱敏，详情仅供 ADMIN 查看。 */
        BulkFields: {
            /** 订单号 */
            order_no?: string | null;
            /** 订单类型 */
            order_type?: string | null;
            /** 订单来源 */
            order_source?: string | null;
            /** 订单状态 */
            order_status?: string | null;
            /** 业务号码 */
            service_no?: string | null;
            /** 操作类型 */
            operation_type?: string | null;
            /** 订单环节 */
            order_stage?: string | null;
            /** 商品名称 */
            product_name?: string | null;
            /** 客户名称 */
            customer_name?: string | null;
            /** 客户经理 */
            customer_manager?: string | null;
            /** 客户经理电话 */
            manager_phone?: string | null;
            /** 责任客户经理 */
            account_manager?: string | null;
            /** 责任客户经理电话 */
            account_manager_phone?: string | null;
            /** 发起方归属 */
            initiator_affiliation?: string | null;
            /** 受理部门 */
            accepting_department?: string | null;
            /** 受理工号 */
            acceptor_no?: string | null;
            /** 开始时间 */
            start_time_raw?: string | null;
            /** 完成时间 */
            finish_time_raw?: string | null;
            /** 是否跨月 */
            cross_month_raw?: string | null;
            /** 当前处理人工号 */
            current_handler_no?: string | null;
            /** 当前处理人姓名 */
            current_handler_name?: string | null;
            /** 用户归属地 */
            user_location?: string | null;
        } & {
            [key: string]: string | null;
        };
        BulkCreate: {
            registry_version: string;
            /** @description 订单号必填。时间和跨月标记按原文保存，不自行生成业务状态。 */
            fields: {
                /** 订单号 */
                order_no: string;
                /** 订单类型 */
                order_type?: string | null;
                /** 订单来源 */
                order_source?: string | null;
                /** 订单状态 */
                order_status?: string | null;
                /** 业务号码 */
                service_no?: string | null;
                /** 操作类型 */
                operation_type?: string | null;
                /** 订单环节 */
                order_stage?: string | null;
                /** 商品名称 */
                product_name?: string | null;
                /** 客户名称 */
                customer_name?: string | null;
                /** 客户经理 */
                customer_manager?: string | null;
                /** 客户经理电话 */
                manager_phone?: string | null;
                /** 责任客户经理 */
                account_manager?: string | null;
                /** 责任客户经理电话 */
                account_manager_phone?: string | null;
                /** 发起方归属 */
                initiator_affiliation?: string | null;
                /** 受理部门 */
                accepting_department?: string | null;
                /** 受理工号 */
                acceptor_no?: string | null;
                /** 开始时间 */
                start_time_raw?: string | null;
                /** 完成时间 */
                finish_time_raw?: string | null;
                /** 是否跨月 */
                cross_month_raw?: string | null;
                /** 当前处理人工号 */
                current_handler_no?: string | null;
                /** 当前处理人姓名 */
                current_handler_name?: string | null;
                /** 用户归属地 */
                user_location?: string | null;
            } & {
                [key: string]: string | null;
            };
        };
        BulkRecord: {
            record_id: string;
            /** @constant */
            category: "BULK";
            /** @enum {string} */
            origin: "MANUAL" | "EXCEL";
            registry_version: string;
            group_id: string;
            group_rows: number;
            batch_id: string | null;
            row_number: number | null;
            /** Format: date-time */
            recorded_at: string;
            fields: components["schemas"]["BulkFields"];
            /** @description 订单视图中，该订单跨批次留存的原始节点行数。 */
            node_count?: number;
            /** @description 订单最近导入批次中不同当前处理人工号数。 */
            handler_count?: number;
        };
        BulkNodePage: {
            snapshot: string;
            page: number;
            page_size: number;
            total: number;
            items: components["schemas"]["BulkRecord"][];
        };
        BulkPage: {
            /** @constant */
            category: "BULK";
            items: components["schemas"]["BulkRecord"][];
            snapshot: string;
            total: number;
            page: number;
            page_size: number;
            by_status: {
                value: string | null;
                count: number;
            }[];
            by_stage: {
                value: string | null;
                count: number;
            }[];
            by_location: {
                value: string | null;
                count: number;
            }[];
            last_imported_at: string | null;
            summary: {
                groups: number;
                departments: number;
                handlers: number;
                locations: number;
                with_finish_time: number;
                /** @description 订单视图中符合条件的订单所含全部节点记录数。 */
                nodes?: number;
            };
            choices: {
                accepting_department: string[];
                user_location: string[];
                cross_month_raw: string[];
                order_status: string[];
                order_stage: string[];
            };
        };
        BulkReminderRequest: {
            snapshot: string;
            /** @enum {string} */
            recipient_role: "HANDLER" | "ACCEPTOR" | "ACCOUNT_MANAGER";
            record_ids: string[];
            /**
             * @description 选中记录或单个员工的全部大宗订单。接收人由服务端查员工工号和有效映射确定。
             * @enum {string}
             */
            scope: "SELECTED" | "EMPLOYEE";
            /**
             * @description ORDER 覆盖订单最新批次全部人员。ROW 仅处理指定原始行。均按人员与订单去重。
             * @default ROW
             * @enum {string}
             */
            selection_unit: "ORDER" | "ROW";
        };
        BulkReminderPreview: {
            preview_id: string | null;
            expires_at: string | null;
            /** @constant */
            mode: "MOCK";
            order_count: number;
            /** @description 同一订单也已选中最新批次时，从催办中排除的旧行数。仅选旧行须重新选择。 */
            historical_count: number;
            employee_total: number;
            repeat_count: number;
            recipients: {
                recipient_no: string;
                recipient_name: string;
                orders: {
                    record_id: string;
                    order_no: string;
                    group_id: string;
                    district?: string | null;
                    type?: string | null;
                    status?: string | null;
                    stage?: string | null;
                    department?: string | null;
                    started?: string | null;
                    cross_month?: string | null;
                }[];
                /** @description 本机虚拟工单共用的测试接收账号掩码，仅模拟。 */
                test_recipient?: string;
            }[];
            issues: {
                order_no: string;
                staff_no: string | null;
                reason: string;
            }[];
        };
        BulkReminderConfirm: {
            preview_id: string;
            /** @constant */
            confirm: true;
            message: string;
            acknowledge_repeats: boolean;
        };
        BulkReminderReceipt: {
            batch_id: string;
            /** @constant */
            mode: "MOCK";
            /** @constant */
            status: "SIMULATED";
            receipt_id: null;
            order_count: number;
            message_count: number;
        };
        BulkReminderMessage: {
            recipient_no: string;
            recipient_name: string;
            orders: {
                record_id: string;
                order_no: string;
                group_id: string;
                district?: string | null;
                type?: string | null;
                status?: string | null;
                stage?: string | null;
                department?: string | null;
                started?: string | null;
                cross_month?: string | null;
            }[];
            /** @description 本机虚拟工单共用的测试接收账号掩码，仅模拟。 */
            test_recipient: string;
            /** @constant */
            mode: "MOCK";
            /** @constant */
            status: "SIMULATED";
            receipt_id: null;
            /** @enum {string} */
            recipient_role: "HANDLER" | "ACCEPTOR" | "ACCOUNT_MANAGER";
            message_id: string;
            batch_id: string;
            message: string;
            operator_name: string;
            confirmed_at: string;
            feedback?: components["schemas"]["MockFeedback"];
        };
        BulkReminderPage: {
            page: number;
            page_size: number;
            total: number;
            items: components["schemas"]["BulkReminderMessage"][];
        };
        OrderFileReceipt: {
            batch_id: string;
            category: components["schemas"]["OrderCategory"];
            file_name: string;
            registry_version: number;
            row_count: number;
            group_count: number;
            committed_at: string;
            operator: string;
        };
        OrderFileHistory: {
            items: components["schemas"]["OrderFileReceipt"][];
        };
        OrderFilePreview: {
            category: components["schemas"]["OrderCategory"];
            preview_id: string | null;
            expires_at: string | null;
            row_count: number;
            group_count: number;
            invalid: number;
            multi_person: number;
            missing_person: number;
            numeric_ids: number;
            new_headers: string[];
            duplicate: components["schemas"]["OrderFileReceipt"] | null;
            items: {
                row: number;
                number: string | null;
                serial_no: string | null;
                staff_no: string | null;
                stage: string | null;
                issue: string | null;
                note: string | null;
            }[];
        };
        OrderFileConfirm: {
            preview_id: string;
            /** @constant */
            confirm: true;
        };
        OrderFileExport: {
            /** @description 当前类别列表的查询条件。空对象导出全部，不接受分页参数。 */
            filters: {
                [key: string]: string;
            };
        };
        ReminderLine: {
            number: string;
            district: string | null;
            type: string | null;
            status: string | null;
            stage: string | null;
            serial?: string | null;
            accepted?: string | null;
            business?: string | null;
            department?: string | null;
            started?: string | null;
            cross_month?: string | null;
        };
        ReminderCard: {
            /** @description 仅含当前接收人的催办订单，按确认时内容展示。 */
            lines: components["schemas"]["ReminderLine"][];
            category: components["schemas"]["OrderCategory"];
            recipient_name: string;
            recipient_role: string;
            message: string;
            /** Format: date-time */
            confirmed_at: string;
            order_count: number;
            districts: string[];
            legacy: boolean;
            /** @description 本机虚拟工单共用的测试接收账号掩码，仅模拟。 */
            test_recipient?: string;
            feedback?: components["schemas"]["MockFeedback"];
        };
        MockFeedback: {
            /** @constant */
            mode: "MOCK";
            /** @enum {string} */
            state: "PENDING" | "RECEIVED";
            /** Format: date-time */
            received_at: string | null;
            /** Format: date-time */
            next_at: string | null;
            /** Format: date-time */
            last_at: string | null;
            reminder_count: number;
        };
        AssistantConnection: {
            /** @description 空字符串移除所选范围的密钥。 */
            key: string;
            /** @description 显式选择在当前 Windows 用户下加密保存，默认仅本次登录。 */
            persist?: boolean;
        };
        AssistantStatus: {
            available: boolean;
            configured: boolean;
            synthetic: boolean;
            temporary: boolean;
            /**
             * @description 仅支持本机加密配置时返回，不返回密钥。
             * @enum {string}
             */
            local_state?: "EMPTY" | "SAVED" | "ERROR";
        };
        AssistantRequest: {
            /** @enum {string} */
            category: "SINGLE" | "BULK";
            question?: string;
            filters?: {
                [key: string]: string;
            };
            model?: boolean;
            /** @description 当前首页分类的匿名分析，已配置密钥时按数据复用。 */
            home?: boolean;
            retry?: boolean;
            /**
             * Format: uuid
             * @description 同一登录会话、同一工单分类的上一轮分析。
             */
            context_id?: string;
        };
        AssistantReport: {
            /** @enum {string} */
            category: "SINGLE" | "BULK";
            headline: string;
            detail: string;
            basis: string;
            total: number;
            evidence: {
                number: string;
                note: string;
            }[];
            connection: components["schemas"]["AssistantStatus"];
            /** @enum {string} */
            source: "LOCAL" | "DEEPSEEK";
            filters: {
                [key: string]: string;
            };
            follow_up?: components["schemas"]["EmployeeFollowUp"];
            plans?: {
                /** @enum {string} */
                role: "HANDLER" | "ACCEPTOR" | "ACCOUNT_MANAGER";
                covered: number;
                people: number;
                blocked: number;
                repeats: number;
            }[];
            record_ids?: string[];
            snapshot?: string;
            advice?: string;
            notice?: string;
            retryable?: boolean;
            context_id?: string;
            cache_hit?: boolean;
            queue?: {
                /** @enum {string} */
                kind: "SUGGEST" | "CANDIDATES" | "STATUS";
                items: {
                    number: string;
                    stage: string;
                    status: string;
                    owner: string;
                }[];
                status?: string;
                status_count?: number;
            };
            bulk_metrics?: {
                missing: number;
                multiple: number;
                waiting: number;
                processing: number;
                completed: number;
            };
            task?: {
                /** @enum {string} */
                kind: "REVIEW" | "CHOOSE" | "BLOCKED" | "LIST";
                label: string;
                /** @enum {string} */
                role?: "HANDLER" | "ACCEPTOR" | "ACCOUNT_MANAGER";
                choices?: string[];
                work_order_ids?: string[];
                scope_total?: number;
                people?: number;
                /**
                 * @description 仅在云端模型返回有效工具调用后标记，由本机后台执行。
                 * @enum {string}
                 */
                tool?: "prepare_reminder" | "open_order_list" | "clarify_scope";
            };
            fallback?: {
                unmatched: number;
                recovered: number;
                additional: number;
            };
            public_metrics?: {
                owners: number;
                reassigned: number;
                unmapped: number;
                reminded: number;
            };
            attention?: {
                districts: number;
                largest_district: number;
                largest_owner: number;
                by_district: {
                    district: string | null;
                    count: number;
                }[];
                by_owner: {
                    employee_id: string;
                    name: string;
                    employee_no: string;
                    count: number;
                }[];
            };
            feedback?: {
                pending: number;
                received: number;
                reminded: number;
                people: number;
            };
            unreminded?: {
                count: number;
                people: number;
                multiple: number;
                missing: number;
            };
            knowledge?: boolean;
        };
    };
    responses: {
        /** @description 请求格式有误 */
        Error400: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Problem"];
            };
        };
        /** @description 未认证 */
        Error401: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Problem"];
            };
        };
        /** @description 不具备 ADMIN 身份或所请求的企业能力不可用 */
        Error403: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Problem"];
            };
        };
        /** @description 资源不存在 */
        Error404: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Problem"];
            };
        };
        /** @description 预览过期、快照失效、幂等键冲突、顺序冲突或重复意图需复核 */
        Error409: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "code": "STALE_PREVIEW",
                 *       "message": "请按当前版本重新预览。",
                 *       "request_id": "req-demo"
                 *     }
                 */
                "application/json": components["schemas"]["Problem"];
            };
        };
        /** @description 字段或业务校验失败 */
        Error422: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Problem"];
            };
        };
        /** @description 内部错误。提交结果未知时先查资源和原回执。 */
        Error500: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Problem"];
            };
        };
        /** @description 登录尝试过多，请稍后再试。 */
        Error429: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        /** @description 路径中资源的内部 ID。 */
        Id: string;
        /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
        Key: string;
        /** @description 从 1 开始。 */
        Page: number;
        /** @description 候选分页上限，待压测复核。 */
        Size: number;
        /** @description 前一次查询返回的快照版本。过期返回 409，需刷新。 */
        Snapshot: string;
        /** @description 起点，包含。 */
        Since: string;
        /** @description 终点，不包含。 */
        Until: string;
        /** @description 原始流水号 */
        FilterSerialNo: string;
        /** @description 原始订单号 */
        FilterOrderNo: string;
        /** @description 区县仅作筛选，不作授权 */
        FilterDistrict: string;
        /** @description 当前最终责任人内部 ID */
        FilterEmployeeId: string;
        /** @description 状态原码，不预设字典映射 */
        FilterStatusCode: string;
        /** @description 原始订单状态说明 */
        FilterStatusText: string;
        /** @description 业务类型说明 */
        FilterBusinessType: string;
        /** @description 工单类型 */
        FilterWorkOrderType: string;
        /** @description 环节原值 */
        FilterStageName: string;
        /** @description 渠道部门 */
        FilterChannelDept: string;
        /** @description 渠道网格 */
        FilterChannelGrid: string;
        /** @description 受理时间下界，含 */
        FilterAcceptedFrom: string;
        /** @description 受理时间上界，不含 */
        FilterAcceptedUntil: string;
        /** @description 源创建时间下界，含 */
        FilterCreatedFrom: string;
        /** @description 源创建时间上界，不含 */
        FilterCreatedUntil: string;
        /** @description 统计期间起点，含。与截止时间成对传递。 */
        FilterPeriodFrom: string;
        /** @description 统计期间终点，不含。未传时建议使用已确认业务时区的当天。 */
        FilterPeriodUntil: string;
        /** @description 按统计期间内不同工单下钻，未传时保留全量匹配工单。 */
        FilterEvent: "NEW" | "CHANGED" | "STATUS_CHANGED";
        /** @description 仅查对应字段缺失的工单。 */
        FilterMissing: "district" | "status_code" | "stage_name" | "business_type";
        /** @description 采用稳定排序，再以工单 ID 消除并列。 */
        OrderSort: "accepted_at" | "-accepted_at" | "created_at_source" | "-created_at_source" | "last_changed_at" | "-last_changed_at";
        /** @description 员工姓名。 */
        StaffName: string;
        /** @description 完整员工工号，包括前导零。 */
        StaffNo: string;
        /** @description 批次处理状态。 */
        BatchState: components["schemas"]["BatchState"];
        /** @description 唯一展示批次号。 */
        BatchNo: string;
        /** @description 查看异常行时选择 INVALID。 */
        RowKind: components["schemas"]["RowCategory"];
        /** @description 关联工单。 */
        OrderId: string;
        /** @description 批量操作组。 */
        GroupId: string;
        /** @description 发送模式。 */
        Mode: components["schemas"]["SendMode"];
        /** @description 逐单结果。 */
        Result: components["schemas"]["DeliveryState"];
        /** @description 未指定时读取当前登记版本。 */
        RegistryVersion: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    overview: {
        parameters: {
            query?: {
                /** @description 原始流水号 */
                serial_no?: components["parameters"]["FilterSerialNo"];
                /** @description 原始订单号 */
                order_no?: components["parameters"]["FilterOrderNo"];
                /** @description 区县仅作筛选，不作授权 */
                district?: components["parameters"]["FilterDistrict"];
                /** @description 当前最终责任人内部 ID */
                employee_id?: components["parameters"]["FilterEmployeeId"];
                /** @description 状态原码，不预设字典映射 */
                status_code?: components["parameters"]["FilterStatusCode"];
                /** @description 原始订单状态说明 */
                status_text?: components["parameters"]["FilterStatusText"];
                /** @description 业务类型说明 */
                business_type?: components["parameters"]["FilterBusinessType"];
                /** @description 工单类型 */
                work_order_type?: components["parameters"]["FilterWorkOrderType"];
                /** @description 环节原值 */
                stage_name?: components["parameters"]["FilterStageName"];
                /** @description 渠道部门 */
                channel_dept?: components["parameters"]["FilterChannelDept"];
                /** @description 渠道网格 */
                channel_grid?: components["parameters"]["FilterChannelGrid"];
                /** @description 受理时间下界，含 */
                accepted_from?: components["parameters"]["FilterAcceptedFrom"];
                /** @description 受理时间上界，不含 */
                accepted_until?: components["parameters"]["FilterAcceptedUntil"];
                /** @description 源创建时间下界，含 */
                created_from?: components["parameters"]["FilterCreatedFrom"];
                /** @description 源创建时间上界，不含 */
                created_until?: components["parameters"]["FilterCreatedUntil"];
                /** @description 统计期间起点，含。与截止时间成对传递。 */
                period_from?: components["parameters"]["FilterPeriodFrom"];
                /** @description 统计期间终点，不含。未传时建议使用已确认业务时区的当天。 */
                period_until?: components["parameters"]["FilterPeriodUntil"];
                /** @description 按统计期间内不同工单下钻，未传时保留全量匹配工单。 */
                event?: components["parameters"]["FilterEvent"];
                /** @description 仅查对应字段缺失的工单。 */
                missing?: components["parameters"]["FilterMissing"];
                /** @description 前一次查询返回的快照版本。过期返回 409，需刷新。 */
                snapshot?: components["parameters"]["Snapshot"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Overview"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    districts: {
        parameters: {
            query?: {
                /** @description 原始流水号 */
                serial_no?: components["parameters"]["FilterSerialNo"];
                /** @description 原始订单号 */
                order_no?: components["parameters"]["FilterOrderNo"];
                /** @description 区县仅作筛选，不作授权 */
                district?: components["parameters"]["FilterDistrict"];
                /** @description 当前最终责任人内部 ID */
                employee_id?: components["parameters"]["FilterEmployeeId"];
                /** @description 状态原码，不预设字典映射 */
                status_code?: components["parameters"]["FilterStatusCode"];
                /** @description 原始订单状态说明 */
                status_text?: components["parameters"]["FilterStatusText"];
                /** @description 业务类型说明 */
                business_type?: components["parameters"]["FilterBusinessType"];
                /** @description 工单类型 */
                work_order_type?: components["parameters"]["FilterWorkOrderType"];
                /** @description 环节原值 */
                stage_name?: components["parameters"]["FilterStageName"];
                /** @description 渠道部门 */
                channel_dept?: components["parameters"]["FilterChannelDept"];
                /** @description 渠道网格 */
                channel_grid?: components["parameters"]["FilterChannelGrid"];
                /** @description 受理时间下界，含 */
                accepted_from?: components["parameters"]["FilterAcceptedFrom"];
                /** @description 受理时间上界，不含 */
                accepted_until?: components["parameters"]["FilterAcceptedUntil"];
                /** @description 源创建时间下界，含 */
                created_from?: components["parameters"]["FilterCreatedFrom"];
                /** @description 源创建时间上界，不含 */
                created_until?: components["parameters"]["FilterCreatedUntil"];
                /** @description 统计期间起点，含。与截止时间成对传递。 */
                period_from?: components["parameters"]["FilterPeriodFrom"];
                /** @description 统计期间终点，不含。未传时建议使用已确认业务时区的当天。 */
                period_until?: components["parameters"]["FilterPeriodUntil"];
                /** @description 按统计期间内不同工单下钻，未传时保留全量匹配工单。 */
                event?: components["parameters"]["FilterEvent"];
                /** @description 仅查对应字段缺失的工单。 */
                missing?: components["parameters"]["FilterMissing"];
                /** @description 前一次查询返回的快照版本。过期返回 409，需刷新。 */
                snapshot?: components["parameters"]["Snapshot"];
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                /** @description 最后变化时间（无变化时取首次登记）早于或等于该时点。区域分析仅增加未变化计数，工单列表按该时点过滤。 */
                unchanged_before?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DistrictPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    employees: {
        parameters: {
            query?: {
                /** @description 原始流水号 */
                serial_no?: components["parameters"]["FilterSerialNo"];
                /** @description 原始订单号 */
                order_no?: components["parameters"]["FilterOrderNo"];
                /** @description 区县仅作筛选，不作授权 */
                district?: components["parameters"]["FilterDistrict"];
                /** @description 当前最终责任人内部 ID */
                employee_id?: components["parameters"]["FilterEmployeeId"];
                /** @description 状态原码，不预设字典映射 */
                status_code?: components["parameters"]["FilterStatusCode"];
                /** @description 原始订单状态说明 */
                status_text?: components["parameters"]["FilterStatusText"];
                /** @description 业务类型说明 */
                business_type?: components["parameters"]["FilterBusinessType"];
                /** @description 工单类型 */
                work_order_type?: components["parameters"]["FilterWorkOrderType"];
                /** @description 环节原值 */
                stage_name?: components["parameters"]["FilterStageName"];
                /** @description 渠道部门 */
                channel_dept?: components["parameters"]["FilterChannelDept"];
                /** @description 渠道网格 */
                channel_grid?: components["parameters"]["FilterChannelGrid"];
                /** @description 受理时间下界，含 */
                accepted_from?: components["parameters"]["FilterAcceptedFrom"];
                /** @description 受理时间上界，不含 */
                accepted_until?: components["parameters"]["FilterAcceptedUntil"];
                /** @description 源创建时间下界，含 */
                created_from?: components["parameters"]["FilterCreatedFrom"];
                /** @description 源创建时间上界，不含 */
                created_until?: components["parameters"]["FilterCreatedUntil"];
                /** @description 统计期间起点，含。与截止时间成对传递。 */
                period_from?: components["parameters"]["FilterPeriodFrom"];
                /** @description 统计期间终点，不含。未传时建议使用已确认业务时区的当天。 */
                period_until?: components["parameters"]["FilterPeriodUntil"];
                /** @description 按统计期间内不同工单下钻，未传时保留全量匹配工单。 */
                event?: components["parameters"]["FilterEvent"];
                /** @description 仅查对应字段缺失的工单。 */
                missing?: components["parameters"]["FilterMissing"];
                /** @description 前一次查询返回的快照版本。过期返回 409，需刷新。 */
                snapshot?: components["parameters"]["Snapshot"];
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                /** @description 员工姓名。 */
                name?: components["parameters"]["StaffName"];
                /** @description 完整员工工号，包括前导零。 */
                employee_no?: components["parameters"]["StaffNo"];
                /** @description 当前员工姓名或工号片段 */
                search?: string;
                /** @description 状态汇总下钻时仅匹配主记录。日常搜索按同一环节来源行匹配原码、说明和时间，无来源行时使用主记录。 */
                summary_status?: "1";
                /** @description 限定未填写区县，允许同时查询空状态或空环节。 */
                district_empty?: "1";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmployeePage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    listOrders: {
        parameters: {
            query?: {
                /** @description 原始流水号 */
                serial_no?: components["parameters"]["FilterSerialNo"];
                /** @description 原始订单号 */
                order_no?: components["parameters"]["FilterOrderNo"];
                /** @description 区县仅作筛选，不作授权 */
                district?: components["parameters"]["FilterDistrict"];
                /** @description 当前最终责任人内部 ID */
                employee_id?: components["parameters"]["FilterEmployeeId"];
                /** @description 状态原码，不预设字典映射 */
                status_code?: components["parameters"]["FilterStatusCode"];
                /** @description 原始订单状态说明 */
                status_text?: components["parameters"]["FilterStatusText"];
                /** @description 业务类型说明 */
                business_type?: components["parameters"]["FilterBusinessType"];
                /** @description 工单类型 */
                work_order_type?: components["parameters"]["FilterWorkOrderType"];
                /** @description 环节原值 */
                stage_name?: components["parameters"]["FilterStageName"];
                /** @description 渠道部门 */
                channel_dept?: components["parameters"]["FilterChannelDept"];
                /** @description 渠道网格 */
                channel_grid?: components["parameters"]["FilterChannelGrid"];
                /** @description 受理时间下界，含 */
                accepted_from?: components["parameters"]["FilterAcceptedFrom"];
                /** @description 受理时间上界，不含 */
                accepted_until?: components["parameters"]["FilterAcceptedUntil"];
                /** @description 源创建时间下界，含 */
                created_from?: components["parameters"]["FilterCreatedFrom"];
                /** @description 源创建时间上界，不含 */
                created_until?: components["parameters"]["FilterCreatedUntil"];
                /** @description 统计期间起点，含。与截止时间成对传递。 */
                period_from?: components["parameters"]["FilterPeriodFrom"];
                /** @description 统计期间终点，不含。未传时建议使用已确认业务时区的当天。 */
                period_until?: components["parameters"]["FilterPeriodUntil"];
                /** @description 按统计期间内不同工单下钻，未传时保留全量匹配工单。 */
                event?: components["parameters"]["FilterEvent"];
                /** @description 仅查对应字段缺失的工单。 */
                missing?: components["parameters"]["FilterMissing"];
                /** @description 前一次查询返回的快照版本。过期返回 409，需刷新。 */
                snapshot?: components["parameters"]["Snapshot"];
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                /** @description 采用稳定排序，再以工单 ID 消除并列。 */
                sort?: components["parameters"]["OrderSort"];
                /** @description 按当前受理工号或姓名片段匹配 */
                owner?: string;
                /** @description 按来源筛选 */
                origin?: "EXCEL" | "MANUAL";
                /** @description 状态汇总下钻时仅匹配主记录。日常搜索按同一环节来源行匹配原码、说明和时间，无来源行时使用主记录。 */
                summary_status?: "1";
                /** @description 环节汇总下钻时只统计有环节记录的工单 */
                stage_only?: "1";
                /** @description 最后变化时间（无变化时取首次登记）早于或等于该时点。区域分析仅增加未变化计数，工单列表按该时点过滤。 */
                unchanged_before?: string;
                /** @description 限定未填写区县，允许同时查询空状态或空环节。 */
                district_empty?: "1";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkOrderPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    createManualOrder: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "fields": {
                 *         "handler_no": "001",
                 *         "handler_name": "示例甲",
                 *         "order_no": "ORDER-DEMO",
                 *         "business_type": "合成业务"
                 *       },
                 *       "note": "补录演示"
                 *     }
                 */
                "application/json": components["schemas"]["ManualCreate"];
            };
        };
        responses: {
            /** @description 首建或重放首建回执 */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkOrder"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    getOrder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkOrder"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    orderChanges: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
            };
            header?: never;
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChangePage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    orderAssignments: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
            };
            header?: never;
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssignmentPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    listOrderStages: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                /** @description 前一次查询返回的快照版本。过期返回 409，需刷新。 */
                snapshot?: components["parameters"]["Snapshot"];
                /** @description 环节原值 */
                stage_name?: components["parameters"]["FilterStageName"];
                /** @description 受理时间下界，含 */
                accepted_from?: components["parameters"]["FilterAcceptedFrom"];
                /** @description 受理时间上界，不含 */
                accepted_until?: components["parameters"]["FilterAcceptedUntil"];
                /** @description 源创建时间下界，含 */
                created_from?: components["parameters"]["FilterCreatedFrom"];
                /** @description 源创建时间上界，不含 */
                created_until?: components["parameters"]["FilterCreatedUntil"];
            };
            header?: never;
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StagePage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    listImports: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                /** @description 唯一展示批次号。 */
                batch_no?: components["parameters"]["BatchNo"];
                /** @description 批次处理状态。 */
                status?: components["parameters"]["BatchState"];
                /** @description 起点，包含。 */
                from?: components["parameters"]["Since"];
                /** @description 终点，不包含。 */
                until?: components["parameters"]["Until"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    uploadImport: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Upload"];
            };
        };
        responses: {
            /** @description 重传命中既有批次，返回当前状态或原回执 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportBatch"];
                };
            };
            /** @description 预览已登记，按 batch_id 查询状态 */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportBatch"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    getImport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportBatch"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    listImportRows: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                /** @description 查看异常行时选择 INVALID。 */
                classification?: components["parameters"]["RowKind"];
            };
            header?: never;
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportRowPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    previewAgain: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 已受理重新预览 */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportBatch"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    commitBatch: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "preview_version": "p3",
                 *       "confirm": true
                 *     }
                 */
                "application/json": components["schemas"]["Confirm"];
            };
        };
        responses: {
            /** @description 原子提交完成或原回执 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportBatch"];
                };
            };
            /** @description 该批次正在提交，请查询状态 */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportBatch"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    previewReminder: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "work_order_ids": [
                 *         "WO-demo"
                 *       ],
                 *       "message": "请核实此演示工单的进展。"
                 *     }
                 */
                "application/json": components["schemas"]["ReminderRequest"];
            };
        };
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReminderPreview"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    confirmReminder: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "preview_id": "N-demo",
                 *       "preview_version": "n1",
                 *       "confirm": true
                 *     }
                 */
                "application/json": components["schemas"]["ConfirmReminder"];
            };
        };
        responses: {
            /** @description 模拟结果或已有结果，逐项查看 mode 和 status */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationGroup"];
                };
            };
            /** @description 已登记发送意图，按组查询状态 */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationGroup"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    notificationHistory: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                /** @description 关联工单。 */
                work_order_id?: components["parameters"]["OrderId"];
                /** @description 批量操作组。 */
                group_id?: components["parameters"]["GroupId"];
                /** @description 发送模式。 */
                mode?: components["parameters"]["Mode"];
                /** @description 逐单结果。 */
                status?: components["parameters"]["Result"];
                /** @description 起点，包含。 */
                from?: components["parameters"]["Since"];
                /** @description 终点，不包含。 */
                until?: components["parameters"]["Until"];
                /** @description 按本批实际模拟消息分页。省略时逐订单返回记录。 */
                view?: "messages";
                /** @description 流水号、订单号、内部编号或历史接收人工号和姓名片段 */
                search?: string;
                /** @description 只查询已启用模拟回执的新消息。 */
                feedback?: "PENDING" | "RECEIVED";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    retryReminder: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Retry"];
            };
        };
        responses: {
            /** @description 模拟或原重试回执 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Notification"];
                };
            };
            /** @description 已登记关联的真实重试意图 */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Notification"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    settings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Settings"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    listFields: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                /** @description 未指定时读取当前登记版本。 */
                version?: components["parameters"]["RegistryVersion"];
                /** @description 缺省查询公众工单，各类别字段登记单独编号。 */
                category?: components["schemas"]["OrderCategory"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RegistryPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    mapIdentity: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["IdentityUpdate"];
            };
        };
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IdentityReceipt"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    runReadOnlyQuery: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "question": "统计本周各区县工单数量和原始状态分布。"
                 *     }
                 */
                "application/json": components["schemas"]["Query"];
            };
        };
        responses: {
            /** @description 查询或处理成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Answer"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    authLogin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginRequest"];
            };
        };
        responses: {
            /** @description 管理员登录成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginResult"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            429: components["responses"]["Error429"];
            500: components["responses"]["Error500"];
        };
    };
    authMe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 获取当前登录身份成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminSession"];
                };
            };
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            500: components["responses"]["Error500"];
        };
    };
    authLogout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 会话已撤销，无响应体 */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            500: components["responses"]["Error500"];
        };
    };
    listMappings: {
        parameters: {
            query?: {
                search?: string;
                state?: "mapped" | "missing" | "conflict";
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 员工 ID 映射和全员汇总，含未映射员工 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MappingPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    addMapping: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MappingCreate"];
            };
        };
        responses: {
            /** @description 按受理工号新增映射，不创建登录账号 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IdentityReceipt"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    deleteMapping: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MappingDelete"];
            };
        };
        responses: {
            /** @description 终止指定映射版本并保留历史 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MappingDeleted"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    mappingHistory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 按员工内部 ID 查看历次映射 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MappingHistory"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    mappingTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 下载五列空白样表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": string;
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    exportMappings: {
        parameters: {
            query?: {
                search?: string;
                state?: "mapped" | "missing" | "conflict";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 导出筛选范围的全部员工 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": string;
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    previewMappings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": string;
            };
        };
        responses: {
            /** @description 本机校验 Excel，最多 5 MiB、5000 行，有效期 10 分钟 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MappingPreview"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    confirmMappings: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MappingConfirm"];
            };
        };
        responses: {
            /** @description 按预览原子提交，不覆盖工单责任关系 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MappingTotals"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    previewDirectorySync: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DirectorySource"];
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": string;
            };
        };
        responses: {
            /** @description 按姓名核对通讯录，仅返回本机员工及工单涉及的人员，不写入 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DirectoryPreview"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    confirmDirectorySync: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MappingConfirm"];
            };
        };
        responses: {
            /** @description 只补齐预览中匹配唯一且无冲突的空缺，忽略例外并保留原映射 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MappingTotals"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            422: components["responses"]["Error422"];
            500: components["responses"]["Error500"];
        };
    };
    listBulkRecords: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                snapshot?: string;
                search?: string;
                accepting_department?: string;
                user_location?: string;
                cross_month_raw?: string;
                order_status?: string;
                order_stage?: string;
                group_id?: string;
                missing?: "order_status" | "order_stage" | "user_location";
                /** @description 默认保留原始行。ORDERS 按订单号取最近批次的当前节点后再筛选、汇总、分页。同批按开始时间倒序，同时间或均不可识别时按原行号升序。 */
                view?: "ORDERS";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询大宗订单或原始行及筛选范围内汇总 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    createBulkRecord: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BulkCreate"];
            };
        };
        responses: {
            /** @description 补录一条大宗工单记录，不按业务字段合并 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkRecord"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    getBulkNodes: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                snapshot?: string;
            };
            header?: never;
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 按记录 ID 查询同订单全部节点，当前节点在首位，其余按批次和原始开始时间排列 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkNodePage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    getBulkRecord: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 按大宗记录内部 ID 查询原始详情 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkRecord"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    previewBulkReminder: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BulkReminderRequest"];
            };
        };
        responses: {
            /** @description 预览大宗催办对象和去重订单，10 分钟有效 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkReminderPreview"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    confirmBulkReminder: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BulkReminderConfirm"];
            };
        };
        responses: {
            /** @description 按人合并并记录本机模拟结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkReminderReceipt"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    bulkReminderHistory: {
        parameters: {
            query?: {
                /** @description 从 1 开始。 */
                page?: components["parameters"]["Page"];
                /** @description 候选分页上限，待压测复核。 */
                page_size?: components["parameters"]["Size"];
                search?: string;
                record_id?: string;
                /** @description 只查询已启用模拟回执的新消息。 */
                feedback?: "PENDING" | "RECEIVED";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查询大宗模拟催办消息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkReminderPage"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    mockReceiveReminder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                category: components["schemas"]["OrderCategory"];
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @constant */
                    action: "MOCK_RECEIVE";
                };
            };
        };
        responses: {
            /** @description 首次点击的本机模拟回执，重复点击时间不变。 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MockFeedback"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            500: components["responses"]["Error500"];
        };
    };
    reminderCard: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                category: components["schemas"]["OrderCategory"];
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 查看单一收件人的模拟催办图片数据和订单清单 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReminderCard"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    downloadReminderSheet: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                category: components["schemas"]["OrderCategory"];
                /** @description 路径中资源的内部 ID。 */
                id: components["parameters"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 下载该收件人确认时的催办清单，不含联系方式 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": string;
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    orderFileHistory: {
        parameters: {
            query?: {
                category?: components["schemas"]["OrderCategory"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 最近 100 个已提交工单批次 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderFileHistory"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    orderTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                category: components["schemas"]["OrderCategory"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 下载当前分类 Excel 空白样表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": string;
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    previewOrderFile: {
        parameters: {
            query: {
                file_name: string;
            };
            header?: never;
            path: {
                category: components["schemas"]["OrderCategory"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": string;
            };
        };
        responses: {
            /** @description 本地校验并按编号和工号预览，10 分钟有效 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderFilePreview"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    confirmOrderFile: {
        parameters: {
            query?: never;
            header: {
                /** @description 写请求在调用主体、数据集和操作范围的唯一键。相同有效载荷重放原回执，同键不同内容返回 409。 */
                "Idempotency-Key": components["parameters"]["Key"];
            };
            path: {
                category: components["schemas"]["OrderCategory"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OrderFileConfirm"];
            };
        };
        responses: {
            /** @description 确认写入同类文件，原始行保留，整批提交 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderFileReceipt"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    exportOrderFile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                category: components["schemas"]["OrderCategory"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OrderFileExport"];
            };
        };
        responses: {
            /** @description 导出筛选结果的所有原始环节行，含原始联系方式 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": string;
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            404: components["responses"]["Error404"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    analyzeOrders: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssistantRequest"];
            };
        };
        responses: {
            /** @description 首页匿名分析、带上下文的业务问答及操作规划。分析本身不发送通知。 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssistantReport"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
    getAssistantConnection: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 当前会话状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssistantStatus"];
                };
            };
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            500: components["responses"]["Error500"];
        };
    };
    setAssistantConnection: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssistantConnection"];
            };
        };
        responses: {
            /** @description 设置或清除本次会话或本机的模型密钥，仅本机演示服务可用 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssistantStatus"];
                };
            };
            400: components["responses"]["Error400"];
            401: components["responses"]["Error401"];
            403: components["responses"]["Error403"];
            409: components["responses"]["Error409"];
            500: components["responses"]["Error500"];
        };
    };
}
